/**
 * Push notifications (APP-1238): what the game modules call when something
 * happens that a player may want a push for. Each helper checks the
 * receiver's switch and their phones, writes the push in each phone's
 * language and hands it to `push.sendPush`, in the caller's transaction, so a
 * move that fails sends nothing. designs/notifications/APP-1238-data-model.md.
 *
 * - A turn: `scheduleTurnCheck` after a game state changes. The check runs once
 *   the player could have been away a minute and pushes only to seats that are
 *   away (`PUSH_AWAY_MS`), at most once per game per `PUSH_REPEAT_MS`.
 * - A join: `notifyRoomJoin` when someone new joins a room an account hosts.
 *   A host already gone (`PUSH_ROOM_AWAY_MS`) hears now; a host still there
 *   hears at their away mark (`runRoomJoinCheck`), unless their screen was
 *   open in the room after the join.
 * - An invite and a friend request: `notifyInvite`, `notifyFriendRequest`.
 */
import { duelTurn, occupant, type SeatColumns } from "@arcadeclub/core/duel";
import type { GameType } from "@arcadeclub/core/games";
import { fmt } from "@arcadeclub/core/i18n/format";
import { type Locale, messages } from "@arcadeclub/core/messages";
import {
	PUSH_AWAY_MS,
	PUSH_REPEAT_MS,
	PUSH_ROOM_AWAY_MS,
	PUSH_ROOM_GAME_TYPES,
	PUSH_TURN_GAME_TYPES,
	type PushEvent,
	type PushTarget,
	resolvePushSettings,
} from "@arcadeclub/core/push";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { BACKGAMMON_DUEL } from "./duel";
import { findGameState } from "./gameSession";
import { TABLE_ENGINES } from "./tableSeats";

type ReadCtx = QueryCtx | MutationCtx;
type SessionId = Id<"gameSessions">;
type ParticipantId = Id<"sessionParticipants">;

/** How long after the away mark a check runs, so a heartbeat on the mark still counts. */
const CHECK_SLACK_MS = 1_000;

/** A day: how long a `pushSends` row is kept for the limit. */
const SEND_KEPT_MS = 24 * 60 * 60_000;
/** Old `pushSends` rows one send prunes; the rest go with later sends. */
const SENDS_PRUNED = 20;

/**
 * One push waiting to go out, by reference: `push.sendPush` turns it into a
 * message only after `deliverable` has checked again that the phone is still
 * this account's, the switch still on and, for a turn, the turn still the
 * same one with the player still away. The token itself never waits in a job.
 */
export type PushDelivery = {
	tokenId: Id<"pushTokens">;
	userId: string;
	event: PushEvent;
	title: string;
	body: string;
	target: PushTarget;
	turn?: { sessionId: SessionId; stamp: number; participantId: ParticipantId };
};

type Text = (locale: Locale) => { title: string; body: string };

/** The account's switches, resolved. */
export async function settingsOf(ctx: ReadCtx, userId: string) {
	const row = await ctx.db
		.query("pushSettings")
		.withIndex("by_user", (q) => q.eq("userId", userId))
		.unique();
	return resolvePushSettings(row);
}

/** A game's name in one language. */
function gameName(locale: Locale, gameType: GameType) {
	return messages[locale].catalog[gameType].title;
}

function pushCopy(locale: Locale) {
	return messages[locale].profile.notifications.push;
}

/** The phones `userId` gets `event` pushes on: none when the switch is off. */
async function phonesFor(ctx: ReadCtx, userId: string, event: PushEvent) {
	if (!(await settingsOf(ctx, userId))[event]) return [];
	return await ctx.db
		.query("pushTokens")
		.withIndex("by_user", (q) => q.eq("userId", userId))
		.collect();
}

/** Queues `text` for each of `phones`, in its language. */
async function send(
	ctx: MutationCtx,
	phones: readonly Doc<"pushTokens">[],
	event: PushEvent,
	target: PushTarget,
	text: Text,
	turn?: PushDelivery["turn"],
) {
	if (phones.length === 0) return;
	const deliveries: PushDelivery[] = phones.map((phone) => ({
		tokenId: phone._id,
		userId: phone.userId,
		event,
		...text(phone.locale),
		target,
		...(turn ? { turn } : {}),
	}));
	await ctx.scheduler.runAfter(0, internal.push.sendPush, { deliveries });
}

/**
 * The deliveries that may still go out now, each with its phone's token: the
 * check `push.sendPush` makes before every try, so a sign-out, an account
 * deletion, a phone that changed hands, a switch turned off or a turn already
 * played stops a push still waiting to go.
 */
export async function stillDeliverable(
	ctx: ReadCtx,
	deliveries: readonly PushDelivery[],
	now: number,
) {
	const out: { delivery: PushDelivery; to: string }[] = [];
	for (const delivery of deliveries) {
		const phone = await ctx.db.get(delivery.tokenId);
		if (phone?.userId !== delivery.userId) continue;
		if (!(await settingsOf(ctx, delivery.userId))[delivery.event]) continue;
		if (delivery.turn && !(await turnStillWaits(ctx, delivery.turn, now)))
			continue;
		out.push({ delivery, to: phone.token });
	}
	return out;
}

/** Whether this turn is still the one pushed for, waiting on a player still away. */
async function turnStillWaits(
	ctx: ReadCtx,
	turn: NonNullable<PushDelivery["turn"]>,
	now: number,
) {
	const session = await ctx.db.get(turn.sessionId);
	if (session?.status !== "active" || !isTurnGame(session.gameType))
		return false;
	if ((await turnStamp(ctx, session.gameType, session._id)) !== turn.stamp)
		return false;
	const { waiting } = await turnSeats(ctx, session);
	if (!waiting.includes(turn.participantId)) return false;
	const seat = await ctx.db.get(turn.participantId);
	return !!seat && !seat.kickedAt && isAway(seat, now);
}

/**
 * Whether `userId` may get another `event` push for this session now, and if
 * so, marks it sent. Each send also prunes a few of the account's day-old rows.
 */
async function takeRepeatSlot(
	ctx: MutationCtx,
	userId: string,
	sessionId: SessionId,
	event: "turn" | "roomJoin",
	now: number,
) {
	const last = await ctx.db
		.query("pushSends")
		.withIndex("by_user_session_event", (q) =>
			q.eq("userId", userId).eq("sessionId", sessionId).eq("event", event),
		)
		.unique();
	if (last && now - last.at < PUSH_REPEAT_MS) return false;
	if (last) await ctx.db.patch(last._id, { at: now });
	else await ctx.db.insert("pushSends", { userId, sessionId, event, at: now });
	const stale = await ctx.db
		.query("pushSends")
		.withIndex("by_user_at", (q) =>
			q.eq("userId", userId).lt("at", now - SEND_KEPT_MS),
		)
		.take(SENDS_PRUNED);
	for (const row of stale) await ctx.db.delete(row._id);
	return true;
}

function isAway(
	seat: Doc<"sessionParticipants">,
	now: number,
	after = PUSH_AWAY_MS,
) {
	return now - seat.lastSeen > after;
}

// ---------------------------------------------------------------------------
// Turns

type TurnGame = "card-games" | "dice-games" | "backgammon";

function isTurnGame(gameType: GameType): gameType is TurnGame {
	return PUSH_TURN_GAME_TYPES.has(gameType as never);
}

/**
 * What changes with every move in this game's state: a table's version, a
 * board's last write. A check whose stamp no longer matches is stale: a later
 * change scheduled its own.
 */
async function turnStamp(
	ctx: ReadCtx,
	gameType: TurnGame,
	sessionId: SessionId,
) {
	if (gameType === "backgammon") {
		const board = await findGameState(ctx, gameType, sessionId);
		return board ? board.updatedAt : null;
	}
	const table = await findGameState(ctx, gameType, sessionId);
	return table ? table.version : null;
}

/**
 * Call after a turn game's state changes: checks, once the players it now
 * waits on could have been away a minute, whether to push them.
 */
export async function scheduleTurnCheck(
	ctx: MutationCtx,
	sessionId: SessionId,
) {
	const session = await ctx.db.get(sessionId);
	if (!session || !isTurnGame(session.gameType)) return;
	const stamp = await turnStamp(ctx, session.gameType, sessionId);
	if (stamp === null) return;
	const now = Date.now();
	await ctx.scheduler.runAfter(
		PUSH_AWAY_MS + CHECK_SLACK_MS,
		internal.push.checkTurn,
		{ sessionId, stamp, since: now },
	);
}

/**
 * A turn game's people now: the seats it waits on (a table's not on
 * autopilot, or the board's) and every seat a person holds, bots left out.
 * The web's tab count (`friends.attention`) reads the same.
 */
export async function turnSeats(
	ctx: ReadCtx,
	session: Doc<"gameSessions">,
): Promise<{ waiting: ParticipantId[]; seated: ParticipantId[] }> {
	const none = { waiting: [], seated: [] };
	const { gameType } = session;
	if (gameType === "card-games" || gameType === "dice-games") {
		const table = await findGameState(ctx, gameType, session._id);
		if (table?.status !== "playing" || !table.game) return none;
		const waiting = TABLE_ENGINES[gameType]
			.waitingOn(table.game as never)
			.flatMap((index) => {
				const seat = table.seats[index];
				return seat?.participantId && !seat.autopilot
					? [seat.participantId]
					: [];
			});
		const seated = table.seats.flatMap((seat) =>
			seat.participantId ? [seat.participantId] : [],
		);
		return { waiting, seated };
	}
	if (gameType !== "backgammon") return none;
	const board = await findGameState(ctx, gameType, session._id);
	if (!board) return none;
	const seats: readonly [string, string] = BACKGAMMON_DUEL.seats;
	const row = board as unknown as SeatColumns<string, ParticipantId> & {
		phase: string;
		activeColor: string;
	};
	const seated = seats.flatMap((color) => {
		const id = occupant<string, ParticipantId>(row, color);
		return id ? [id] : [];
	});
	// A double waits on the other player's answer, not the player to move.
	const offeredBy = board.cube?.offeredBy;
	if (offeredBy && board.phase !== "finished") {
		const answering = seats.find((color) => color !== offeredBy);
		const id = answering
			? occupant<string, ParticipantId>(row, answering)
			: null;
		return { waiting: id ? [id] : [], seated };
	}
	const mover = occupant<string, ParticipantId>(row, board.activeColor);
	return {
		waiting: mover && duelTurn(seats, row, mover).ok ? [mover] : [],
		seated,
	};
}

/**
 * The check `scheduleTurnCheck` leaves: pushes each waited-on account that is
 * away, and looks again when one still there would go away, for as long as
 * this turn lasts (`TURN_WATCH_MS` at most). Returns when to look again.
 */
export async function runTurnCheck(
	ctx: MutationCtx,
	sessionId: SessionId,
	stamp: number,
	now: number,
): Promise<number | null> {
	const session = await ctx.db.get(sessionId);
	if (session?.status !== "active" || !isTurnGame(session.gameType))
		return null;
	if ((await turnStamp(ctx, session.gameType, sessionId)) !== stamp)
		return null;
	const gameType = session.gameType;
	const { waiting, seated } = await turnSeats(ctx, session);
	let lookAgain: number | null = null;
	for (const id of waiting) {
		// Against bots alone nobody is waited for: a solo game pushes nothing.
		if (!seated.some((other) => other !== id)) continue;
		const seat = await ctx.db.get(id);
		if (!seat?.userId || seat.kickedAt) continue;
		const { userId } = seat;
		const phones = await phonesFor(ctx, userId, "turn");
		if (phones.length === 0) continue;
		if (!isAway(seat, now)) {
			const goesAway = seat.lastSeen + PUSH_AWAY_MS + CHECK_SLACK_MS;
			lookAgain = lookAgain === null ? goesAway : Math.min(lookAgain, goesAway);
			continue;
		}
		if (!(await takeRepeatSlot(ctx, userId, sessionId, "turn", now))) continue;
		await send(
			ctx,
			phones,
			"turn",
			{ kind: "game", gameType, sessionId },
			(locale) => ({
				title: pushCopy(locale).turnTitle,
				body: fmt(pushCopy(locale).turnBody, {
					game: gameName(locale, gameType),
				}),
			}),
			{ sessionId, stamp, participantId: id },
		);
	}
	return lookAgain;
}

// ---------------------------------------------------------------------------
// Rooms, invites and friends

/**
 * Someone new took a place to play in `session` (call it after the game
 * seated them, never for a watcher): its host hears of it when the host is an
 * account and has not heard of a join here in the last `PUSH_REPEAT_MS`. A
 * host gone from the room hears now; for a host still there, a check runs at
 * the moment they would count as gone (`runRoomJoinCheck`), so a host who just
 * switched apps hears of it too.
 */
export async function notifyRoomJoin(
	ctx: MutationCtx,
	session: Doc<"gameSessions">,
	joinerId: ParticipantId,
) {
	if (!PUSH_ROOM_GAME_TYPES.has(session.gameType)) return;
	const host = await roomHost(ctx, session);
	if (!host) return;
	if ((await phonesFor(ctx, host.userId, "roomJoin")).length === 0) return;
	const now = Date.now();
	if (isAway(host, now, PUSH_ROOM_AWAY_MS)) {
		await sendRoomJoin(ctx, session, host.userId, joinerId, now);
		return;
	}
	await ctx.scheduler.runAt(
		host.lastSeen + PUSH_ROOM_AWAY_MS + CHECK_SLACK_MS,
		internal.push.checkRoomJoin,
		{ sessionId: session._id, hostId: host._id, joinerId, joinedAt: now },
	);
}

/**
 * The check `notifyRoomJoin` leaves for a host who was still in the room:
 * pushes once the host is gone, unless a screen of theirs was open in the
 * room after the join (they saw who came; the phone sends no heartbeat from
 * the background), the room is over, someone else hosts it now or the
 * newcomer was removed. Returns when to look again, while the host is not
 * gone yet.
 */
export async function runRoomJoinCheck(
	ctx: MutationCtx,
	job: {
		sessionId: SessionId;
		hostId: ParticipantId;
		joinerId: ParticipantId;
		joinedAt: number;
	},
	now: number,
): Promise<number | null> {
	const session = await ctx.db.get(job.sessionId);
	if (session?.status !== "lobby" && session?.status !== "active") return null;
	if (session.hostParticipantId !== job.hostId) return null;
	const host = await roomHost(ctx, session);
	if (!host || host.lastSeen > job.joinedAt) return null;
	if (!isAway(host, now, PUSH_ROOM_AWAY_MS))
		return host.lastSeen + PUSH_ROOM_AWAY_MS + CHECK_SLACK_MS;
	await sendRoomJoin(ctx, session, host.userId, job.joinerId, now);
	return null;
}

/** The room's host, when an account still holds that place. */
async function roomHost(ctx: ReadCtx, session: Doc<"gameSessions">) {
	const host = session.hostParticipantId
		? await ctx.db.get(session.hostParticipantId)
		: null;
	if (!host?.userId || host.kickedAt) return null;
	return { ...host, userId: host.userId };
}

/** Tells the host who joined, within the room's join limit. */
async function sendRoomJoin(
	ctx: MutationCtx,
	session: Doc<"gameSessions">,
	userId: string,
	joinerId: ParticipantId,
	now: number,
) {
	const joiner = await ctx.db.get(joinerId);
	if (!joiner || joiner.kickedAt || joiner.sessionId !== session._id) return;
	const phones = await phonesFor(ctx, userId, "roomJoin");
	if (phones.length === 0) return;
	if (!(await takeRepeatSlot(ctx, userId, session._id, "roomJoin", now)))
		return;
	const { gameType } = session;
	await send(
		ctx,
		phones,
		"roomJoin",
		{ kind: "game", gameType, sessionId: session._id },
		(locale) => ({
			title: fmt(pushCopy(locale).roomJoinTitle, { name: joiner.displayName }),
			body: fmt(pushCopy(locale).roomJoinBody, {
				game: gameName(locale, gameType),
			}),
		}),
	);
}

/** `toUserId` was invited by `fromName` to the room with `joinCode`. */
export async function notifyInvite(
	ctx: MutationCtx,
	toUserId: string,
	fromName: string,
	session: Doc<"gameSessions">,
	joinCode: string,
) {
	const { gameType } = session;
	await send(
		ctx,
		await phonesFor(ctx, toUserId, "invite"),
		"invite",
		{ kind: "invite", code: joinCode, userId: toUserId },
		(locale) => ({
			title: fmt(pushCopy(locale).inviteTitle, { name: fromName }),
			body: fmt(pushCopy(locale).inviteBody, {
				game: gameName(locale, gameType),
			}),
		}),
	);
}

/** `toUserId` got a friend request from `fromName`. */
export async function notifyFriendRequest(
	ctx: MutationCtx,
	toUserId: string,
	fromName: string,
) {
	await send(
		ctx,
		await phonesFor(ctx, toUserId, "friendRequest"),
		"friendRequest",
		{ kind: "friends" },
		(locale) => ({
			title: pushCopy(locale).friendRequestTitle,
			body: fmt(pushCopy(locale).friendRequestBody, { name: fromName }),
		}),
	);
}
