/**
 * Push notifications (APP-1238): a player's phones and switches, and the
 * internal jobs that check turns and deliver through Expo's push service.
 * The rules that decide who gets what are in `lib/push.ts`.
 * designs/notifications/APP-1238-data-model.md.
 *
 * The public functions are the phone's: register this install's Expo push
 * token, release it on sign-out, and read and set the switches. None takes a
 * user id: the caller is whoever their token says.
 *
 * Delivery: `sendPush` posts to Expo and reads the tickets; `checkReceipts`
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
import {
	internalAction,
	internalMutation,
	mutation,
	query,
} from "./_generated/server";
import { getOptionalUserId, requireUserId } from "./lib/auth";
import { gameError } from "./lib/errors";
import { runTurnCheck, settingsOf } from "./lib/push";
import { literals } from "./lib/validators";

const EXPO_SEND = "https://exp.host/--/api/v2/push/send";
const EXPO_RECEIPTS = "https://exp.host/--/api/v2/push/getReceipts";

/** Expo's own limits per request. */
const SEND_CHUNK = 100;
const RECEIPT_CHUNK = 300;

/** Expo asks for a wait before reading receipts, and keeps them a day. */
const RECEIPT_DELAY_MS = 15 * 60_000;

/**
 * The waits before posting a batch Expo did not take again: no answer, too
 * many requests, or Expo's own error. Three more tries over about ten
 * minutes; a turn push later than that is no use.
 */
export const SEND_RETRY_DELAYS_MS = [30_000, 120_000, 480_000] as const;

/** A Clerk session id (`sess_…`), as the phone sends it. */
const SESSION_ID = /^sess_[A-Za-z0-9]{1,64}$/;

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
		gameType: v.string(),
		sessionId: v.string(),
	}),
	v.object({ kind: v.literal("invite"), code: v.string() }),
	v.object({ kind: v.literal("friends") }),
);

const pushMessageValidator = v.object({
	to: v.string(),
	title: v.string(),
	body: v.string(),
	data: v.object({ target: targetValidator }),
	sound: v.literal("default"),
});

// ---------------------------------------------------------------------------
// The phone

/**
 * Remembers this install's token for the caller, in the language its pushes
 * are written in and under the Clerk session it is signed in with. A token is
 * one install, so a token another account held moves here: the phone changed
 * hands, and the other account must stop getting pushes on it. An account
 * keeps its newest `MAX_PUSH_DEVICES` phones.
 */
export const registerDevice = mutation({
	args: {
		token: v.string(),
		platform: v.union(v.literal("ios"), v.literal("android")),
		locale: v.union(v.literal("en"), v.literal("nl")),
		sessionId: v.string(),
	},
	returns: v.null(),
	handler: async (ctx, { token, platform, locale, sessionId }) => {
		const userId = await requireUserId(ctx);
		if (!isExpoPushToken(token) || !SESSION_ID.test(sessionId)) {
			throw gameError("pushTokenInvalid");
		}
		const now = Date.now();
		const held = await ctx.db
			.query("pushTokens")
			.withIndex("by_token", (q) => q.eq("token", token))
			.collect();
		const [mine, ...rest] = held;
		for (const row of rest) await ctx.db.delete(row._id);
		const fields = { userId, platform, locale, sessionId, updatedAt: now };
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
		return null;
	},
});

/**
 * Forgets this install's token on sign-out. Needs no sign-in, since the phone
 * may have signed out by the time this arrives: holding both the token and
 * the session it registered under is the proof, which only that phone has.
 * A token registered since under another session stays.
 */
export const releaseDevice = mutation({
	args: { token: v.string(), sessionId: v.string() },
	returns: v.null(),
	handler: async (ctx, { token, sessionId }) => {
		const rows = await ctx.db
			.query("pushTokens")
			.withIndex("by_token", (q) => q.eq("token", token))
			.collect();
		for (const row of rows) {
			if (row.sessionId === sessionId) await ctx.db.delete(row._id);
		}
		return null;
	},
});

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

/**
 * Posts the pushes to Expo. A ticket that says the install is gone forgets
 * its token; the others are checked again by receipt. A batch Expo did not
 * take for a passing reason is posted again later, a bounded number of times
 * (`attempt` counts the tries made).
 */
export const sendPush = internalAction({
	args: {
		messages: v.array(pushMessageValidator),
		attempt: v.optional(v.number()),
	},
	returns: v.null(),
	handler: async (ctx, { messages, attempt = 0 }) => {
		const gone: string[] = [];
		const pending: { id: string; token: string }[] = [];
		const again: typeof messages = [];
		for (const batch of chunks(messages, SEND_CHUNK)) {
			let tickets: Ticket[];
			try {
				const answer = (await postJson(EXPO_SEND, batch)) as {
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
				if (retry) again.push(...batch);
				continue;
			}
			tickets.forEach((ticket, index) => {
				const token = batch[index]?.to;
				if (!token) return;
				if (ticket.status === "ok" && ticket.id)
					pending.push({ id: ticket.id, token });
				else if (ticket.details?.error === "DeviceNotRegistered")
					gone.push(token);
				else if (ticket.status === "error")
					console.error("push.sendPush ticket", ticket.details?.error);
			});
		}
		if (gone.length) {
			await ctx.runMutation(internal.push.forgetTokens, { tokens: gone });
		}
		if (again.length) {
			await ctx.scheduler.runAfter(
				SEND_RETRY_DELAYS_MS[attempt] as number,
				internal.push.sendPush,
				{ messages: again, attempt: attempt + 1 },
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
