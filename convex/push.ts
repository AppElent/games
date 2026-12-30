/**
 * Push notifications (APP-1238): a player's phones and switches, and the
 * internal jobs that check turns and deliver through Expo's push service.
 * The rules that decide who gets what are in `lib/push.ts`.
 * designs/notifications/APP-1238-data-model.md.
 *
 * The public functions are the phone's: register this install's Expo push
 * token, release it on sign-out, and read and set the switches. Registering
 * names the account the phone means (`requireExpectedUserId`), so a call held
 * through a reconnect never lands on whoever signed in since; it hands back a
 * release key, which alone lets the signed-out phone forget the token. It
 * also names the Clerk session it is signed in with, so a session Clerk ends
 * anywhere drops the phone (`forgetSession`, from `POST /clerk/webhook`).
 *
 * Delivery: `sendPush` checks every push again (`stillDeliverable`), then posts
 * to Expo and reads the tickets; `checkReceipts`
 * reads the receipts a quarter of an hour later. An install Expo says is gone
 * (`DeviceNotRegistered`) is forgotten from either.
 */
import {
	isExpoPushToken,
	MAX_PUSH_DEVICES,
	PUSH_EVENTS,
	TURN_WATCH_MS,
} from "@arcadeclub/core/push";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
	internalAction,
	internalMutation,
	internalQuery,
	mutation,
	type QueryCtx,
	query,
} from "./_generated/server";
import {
	getOptionalUserId,
	requireExpectedUserId,
	requireUserId,
} from "./lib/auth";
import { gameError } from "./lib/errors";
import {
	runRoomJoinCheck,
	runTurnCheck,
	settingsOf,
	stillDeliverable,
} from "./lib/push";
import { literals } from "./lib/validators";
import { gameTypeValidator } from "./schema";

const EXPO_SEND = "https://exp.host/--/api/v2/push/send";
const EXPO_RECEIPTS = "https://exp.host/--/api/v2/push/getReceipts";

/** Expo's own limits per request. */
const SEND_CHUNK = 100;
const RECEIPT_CHUNK = 300;

/** Expo asks for a wait before reading receipts, and keeps them a day. */
const RECEIPT_DELAY_MS = 15 * 60_000;

/**
 * The waits before posting a batch Expo did not take again: no answer, too
 * many requests, or Expo's own error. Three more tries over seven and a half
 * minutes; a turn push a retry delivers restarts its game's limit
 * (`markTurnsSent`).
 */
export const SEND_RETRY_DELAYS_MS = [30_000, 120_000, 300_000] as const;

/** A release key as `registerDevice` makes it. */
const RELEASE_KEY = /^rel_[0-9a-f]{32}$/;

/** A Clerk session id. */
const SESSION_ID = /^sess_[A-Za-z0-9]{1,64}$/;

/**
 * How long an ended session's phone may still reach us (APP-2347). Clerk's
 * tokens live 60 seconds, so a phone whose session just ended can call
 * `registerDevice` for about a minute more; this leaves room for clock skew.
 */
export const ENDED_SESSION_WINDOW_MS = 5 * 60_000;

const eventValidator = literals(PUSH_EVENTS);

const settingsValidator = v.object({
	turn: v.boolean(),
	roomJoin: v.boolean(),
	invite: v.boolean(),
	friendRequest: v.boolean(),
});

const targetValidator = v.union(
	v.object({
		kind: v.literal("game"),
		gameType: gameTypeValidator,
		sessionId: v.string(),
	}),
	v.object({
		kind: v.literal("invite"),
		code: v.string(),
		// Pushes queued before APP-2326 carry no recipient.
		userId: v.optional(v.string()),
	}),
	v.object({ kind: v.literal("friends") }),
);

const deliveryValidator = v.object({
	tokenId: v.id("pushTokens"),
	userId: v.string(),
	event: eventValidator,
	title: v.string(),
	body: v.string(),
	target: targetValidator,
	turn: v.optional(
		v.object({
			sessionId: v.id("gameSessions"),
			stamp: v.number(),
			participantId: v.id("sessionParticipants"),
		}),
	),
});

// ---------------------------------------------------------------------------
// The phone

/**
 * Remembers this install's token for the caller, in the language its pushes
 * are written in, and hands back its release key: the same one while this
 * account keeps the phone, a new one when it comes from another account. A
 * token is one install, so a token another account held moves here: the phone
 * changed hands, and the other account must stop getting pushes on it (its
 * release key stops working with it). An account keeps its newest `MAX_PUSH_DEVICES`
 * phones.
 *
 * `sessionId` is the Clerk session the phone is signed in with. The shared
 * Clerk `convex` token does not carry it, so the phone says; it only ever
 * labels the caller's own row. Builds before APP-2328 send none.
 *
 * A session that just ended stores nothing (APP-2347): its phone can still
 * call while its last token lives, after `forgetSession` already forgot it.
 * The phone gets a release key that matches no row, so its later release is
 * a no-op.
 */
export const registerDevice = mutation({
	args: {
		token: v.string(),
		platform: v.union(v.literal("ios"), v.literal("android")),
		locale: v.union(v.literal("en"), v.literal("nl")),
		expectedUserId: v.string(),
		sessionId: v.optional(v.string()),
	},
	returns: v.object({ releaseKey: v.string() }),
	handler: async (
		ctx,
		{ token, platform, locale, expectedUserId, sessionId },
	) => {
		const userId = await requireExpectedUserId(ctx, expectedUserId);
		if (!isExpoPushToken(token)) throw gameError("pushTokenInvalid");
		if (sessionId !== undefined && !SESSION_ID.test(sessionId))
			throw gameError("pushTokenInvalid");

		const now = Date.now();
		if (sessionId !== undefined) {
			const ended = await endedSession(ctx, userId, sessionId);
			if (ended && ended.until > now) return { releaseKey: newReleaseKey() };
		}
		const held = await ctx.db
			.query("pushTokens")
			.withIndex("by_token", (q) => q.eq("token", token))
			.collect();
		const [mine, ...rest] = held;
		for (const row of rest) await ctx.db.delete(row._id);
		// The same account registering again keeps its key, so a response the
		// phone never saw leaves the key it holds working. A phone that changed
		// hands gets a new one.
		const releaseKey =
			mine?.userId === userId ? mine.releaseKey : newReleaseKey();
		const fields = {
			userId,
			platform,
			locale,
			releaseKey,
			sessionId,
			updatedAt: now,
		};
		if (mine) await ctx.db.patch(mine._id, fields);
		else await ctx.db.insert("pushTokens", { token, ...fields });

		const phones = await ctx.db
			.query("pushTokens")
			.withIndex("by_user", (q) => q.eq("userId", userId))
			.collect();
		const oldestFirst = phones.sort((a, b) => a.updatedAt - b.updatedAt);
		for (const row of oldestFirst.slice(0, -MAX_PUSH_DEVICES)) {
			await ctx.db.delete(row._id);
		}
		return { releaseKey };
	},
});

/**
 * Forgets this install's token on sign-out. Needs no sign-in, since the phone
 * may have signed out by the time this arrives: the release key the server
 * handed out for this registration is the proof, which only that phone holds.
 * A registration made since (by another account, or again) has a new key and
 * stays.
 */
export const releaseDevice = mutation({
	args: { token: v.string(), releaseKey: v.string() },
	returns: v.null(),
	handler: async (ctx, { token, releaseKey }) => {
		if (!isExpoPushToken(token) || !RELEASE_KEY.test(releaseKey)) return null;
		const rows = await ctx.db
			.query("pushTokens")
			.withIndex("by_token", (q) => q.eq("token", token))
			.collect();
		for (const row of rows) {
			if (row.releaseKey === releaseKey) await ctx.db.delete(row._id);
		}
		return null;
	},
});

/**
 * A Clerk session that ended anywhere (signed out, revoked in the account
 * portal, expired), from `POST /clerk/webhook`: that account's phones
 * registered under it get no more pushes. So do its phones registered by a
 * build that sent no session (before APP-2328), since nothing says which
 * session they were; such a phone still signed in registers again when it
 * next opens. Phones registered under the account's other sessions, and
 * every other account's, stay.
 *
 * The session then stays closed to `registerDevice` for
 * `ENDED_SESSION_WINDOW_MS` (APP-2347), so a registration its phone sends
 * after this, while its last token lives, stores nothing.
 */
export const forgetSession = internalMutation({
	args: { userId: v.string(), sessionId: v.string() },
	returns: v.null(),
	handler: async (ctx, { userId, sessionId }) => {
		const phones = await ctx.db
			.query("pushTokens")
			.withIndex("by_user", (q) => q.eq("userId", userId))
			.collect();
		for (const phone of phones) {
			if (phone.sessionId === undefined || phone.sessionId === sessionId)
				await ctx.db.delete(phone._id);
		}

		const until = Date.now() + ENDED_SESSION_WINDOW_MS;
		const ended = await endedSession(ctx, userId, sessionId);
		const markerId = ended
			? ended._id
			: await ctx.db.insert("pushEndedSessions", { userId, sessionId, until });
		if (ended) await ctx.db.patch(markerId, { until });
		// Only the marker's id: Convex keeps a finished job's arguments for a
		// week, longer than the marker itself.
		await ctx.scheduler.runAt(until, internal.push.sweepEndedSession, {
			markerId,
		});
		return null;
	},
});

/**
 * The end of an ended session's window: it opens to `registerDevice` again,
 * unless a repeat end event kept it closed for longer.
 */
export const sweepEndedSession = internalMutation({
	args: { markerId: v.id("pushEndedSessions") },
	returns: v.null(),
	handler: async (ctx, { markerId }) => {
		const ended = await ctx.db.get(markerId);
		if (ended && ended.until <= Date.now()) await ctx.db.delete(ended._id);
		return null;
	},
});

async function endedSession(ctx: QueryCtx, userId: string, sessionId: string) {
	return await ctx.db
		.query("pushEndedSessions")
		.withIndex("by_user_session", (q) =>
			q.eq("userId", userId).eq("sessionId", sessionId),
		)
		.unique();
}

function newReleaseKey() {
	return `rel_${crypto.randomUUID().replace(/-/g, "")}`;
}

/** The caller's switches; null for a guest. */
export const settings = query({
	args: {},
	returns: v.union(v.null(), settingsValidator),
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		return userId ? await settingsOf(ctx, userId) : null;
	},
});

/** Turns one of the caller's switches on or off, from the next event on. */
export const setSetting = mutation({
	args: { event: eventValidator, on: v.boolean() },
	returns: v.null(),
	handler: async (ctx, { event, on }) => {
		const userId = await requireUserId(ctx);
		const row = await ctx.db
			.query("pushSettings")
			.withIndex("by_user", (q) => q.eq("userId", userId))
			.unique();
		const now = Date.now();
		if (row) await ctx.db.patch(row._id, { [event]: on, updatedAt: now });
		else
			await ctx.db.insert("pushSettings", {
				userId,
				[event]: on,
				updatedAt: now,
			});
		return null;
	},
});

// ---------------------------------------------------------------------------
// Turns

/** `lib/push.ts` `scheduleTurnCheck`'s job: pushes, then looks again while the turn lasts. */
export const checkTurn = internalMutation({
	args: {
		sessionId: v.id("gameSessions"),
		stamp: v.number(),
		since: v.number(),
	},
	returns: v.null(),
	handler: async (ctx, { sessionId, stamp, since }) => {
		const now = Date.now();
		const lookAgain = await runTurnCheck(ctx, sessionId, stamp, now);
		if (lookAgain !== null && lookAgain - since < TURN_WATCH_MS) {
			await ctx.scheduler.runAt(lookAgain, internal.push.checkTurn, {
				sessionId,
				stamp,
				since,
			});
		}
		return null;
	},
});

// ---------------------------------------------------------------------------
// Room joins

/** `lib/push.ts` `notifyRoomJoin`'s job for a host who was still in the room. */
export const checkRoomJoin = internalMutation({
	args: {
		sessionId: v.id("gameSessions"),
		hostId: v.id("sessionParticipants"),
		joinerId: v.id("sessionParticipants"),
		joinedAt: v.number(),
	},
	returns: v.null(),
	handler: async (ctx, args) => {
		const lookAgain = await runRoomJoinCheck(ctx, args, Date.now());
		if (lookAgain !== null)
			await ctx.scheduler.runAt(lookAgain, internal.push.checkRoomJoin, args);
		return null;
	},
});

// ---------------------------------------------------------------------------
// Delivery

interface Ticket {
	status: "ok" | "error";
	id?: string;
	message?: string;
	details?: { error?: string };
}

function chunks<T>(items: readonly T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size)
		out.push(items.slice(i, i + size));
	return out;
}

class PushHttpError extends Error {
	constructor(readonly status: number) {
		super(`Expo push: HTTP ${status}`);
	}
}

/** Worth trying again: no answer at all, a rate limit, or Expo's own fault. */
function isTransient(error: unknown) {
	if (!(error instanceof PushHttpError)) return true;
	return error.status === 429 || error.status >= 500;
}

async function postJson(url: string, body: unknown): Promise<unknown> {
	const response = await fetch(url, {
		method: "POST",
		headers: { Accept: "application/json", "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	if (!response.ok) throw new PushHttpError(response.status);
	return await response.json();
}

/** `sendPush`'s check before each try: the deliveries that may still go, with their tokens. */
export const deliverable = internalQuery({
	args: { deliveries: v.array(deliveryValidator) },
	returns: v.array(v.object({ delivery: deliveryValidator, to: v.string() })),
	handler: async (ctx, { deliveries }) =>
		await stillDeliverable(ctx, deliveries, Date.now()),
});

/**
 * Posts the pushes that may still go (`deliverable`) to Expo. A ticket that
 * says the install is gone forgets its token; the others are checked again by
 * receipt. A batch Expo did not take for a passing reason is checked and
 * posted again later, a bounded number of times (`attempt` counts the tries
 * made).
 */
export const sendPush = internalAction({
	args: {
		deliveries: v.array(deliveryValidator),
		attempt: v.optional(v.number()),
	},
	returns: v.null(),
	handler: async (ctx, { deliveries, attempt = 0 }) => {
		const ready = await ctx.runQuery(internal.push.deliverable, {
			deliveries,
		});
		const gone: string[] = [];
		const pending: { id: string; token: string }[] = [];
		const again: typeof deliveries = [];
		const lateTurns: { userId: string; sessionId: Id<"gameSessions"> }[] = [];
		for (const batch of chunks(ready, SEND_CHUNK)) {
			const messages = batch.map(({ delivery, to }) => ({
				to,
				title: delivery.title,
				body: delivery.body,
				data: { target: delivery.target },
				sound: "default" as const,
			}));
			let tickets: Ticket[];
			try {
				const answer = (await postJson(EXPO_SEND, messages)) as {
					data?: Ticket[];
					errors?: { code?: string }[];
				};
				// A whole-request refusal comes back as 200 with `errors` and no data.
				if (answer.errors?.length) {
					console.error(
						"push.sendPush refused",
						answer.errors.map((error) => error.code),
					);
				}
				tickets = answer.data ?? [];
			} catch (error) {
				const retry =
					isTransient(error) && attempt < SEND_RETRY_DELAYS_MS.length;
				console.error("push.sendPush failed", {
					attempt,
					retry,
					error: String(error),
				});
				if (retry) again.push(...batch.map(({ delivery }) => delivery));
				continue;
			}
			tickets.forEach((ticket, index) => {
				const token = messages[index]?.to;
				if (!token) return;
				if (ticket.status === "ok" && ticket.id) {
					pending.push({ id: ticket.id, token });
					const { turn, userId } = batch[index]?.delivery ?? {};
					// A retry went out later than its slot says: the limit counts
					// from now.
					if (attempt > 0 && turn && userId)
						lateTurns.push({ userId, sessionId: turn.sessionId });
				} else if (ticket.details?.error === "DeviceNotRegistered")
					gone.push(token);
				else if (ticket.status === "error")
					console.error("push.sendPush ticket", ticket.details?.error);
			});
		}
		if (gone.length) {
			await ctx.runMutation(internal.push.forgetTokens, { tokens: gone });
		}
		if (lateTurns.length) {
			await ctx.runMutation(internal.push.markTurnsSent, { sends: lateTurns });
		}
		if (again.length) {
			await ctx.scheduler.runAfter(
				SEND_RETRY_DELAYS_MS[attempt] as number,
				internal.push.sendPush,
				{ deliveries: again, attempt: attempt + 1 },
			);
		}
		if (pending.length) {
			await ctx.scheduler.runAfter(
				RECEIPT_DELAY_MS,
				internal.push.checkReceipts,
				{
					tickets: pending,
				},
			);
		}
		return null;
	},
});

/** Reads the receipts of sent tickets and forgets the installs that are gone. */
export const checkReceipts = internalAction({
	args: { tickets: v.array(v.object({ id: v.string(), token: v.string() })) },
	returns: v.null(),
	handler: async (ctx, { tickets }) => {
		const gone: string[] = [];
		for (const batch of chunks(tickets, RECEIPT_CHUNK)) {
			let receipts: Record<string, Ticket>;
			try {
				const answer = (await postJson(EXPO_RECEIPTS, {
					ids: batch.map((ticket) => ticket.id),
				})) as { data?: Record<string, Ticket> };
				receipts = answer.data ?? {};
			} catch (error) {
				console.error("push.checkReceipts failed", String(error));
				continue;
			}
			for (const ticket of batch) {
				const receipt = receipts[ticket.id];
				if (receipt?.details?.error === "DeviceNotRegistered")
					gone.push(ticket.token);
				else if (receipt?.status === "error")
					console.error("push.checkReceipts receipt", receipt.details?.error);
			}
		}
		if (gone.length) {
			await ctx.runMutation(internal.push.forgetTokens, { tokens: gone });
		}
		return null;
	},
});

/** Forgets installs Expo reported as gone. */
export const forgetTokens = internalMutation({
	args: { tokens: v.array(v.string()) },
	returns: v.null(),
	handler: async (ctx, { tokens }) => {
		for (const token of new Set(tokens)) {
			const rows = await ctx.db
				.query("pushTokens")
				.withIndex("by_token", (q) => q.eq("token", token))
				.collect();
			for (const row of rows) await ctx.db.delete(row._id);
		}
		return null;
	},
});

/**
 * A turn push a retry delivered late: its game's 10-minute limit
 * (`PUSH_REPEAT_MS`) counts from the delivery, not from when it was queued.
 */
export const markTurnsSent = internalMutation({
	args: {
		sends: v.array(
			v.object({ userId: v.string(), sessionId: v.id("gameSessions") }),
		),
	},
	returns: v.null(),
	handler: async (ctx, { sends }) => {
		const now = Date.now();
		for (const { userId, sessionId } of sends) {
			const row = await ctx.db
				.query("pushSends")
				.withIndex("by_user_session_event", (q) =>
					q.eq("userId", userId).eq("sessionId", sessionId).eq("event", "turn"),
				)
				.unique();
			if (row && row.at < now) await ctx.db.patch(row._id, { at: now });
		}
		return null;
	},
});
