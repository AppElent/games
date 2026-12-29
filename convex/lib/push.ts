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
 * - A join: `notifyRoomJoin` when someone new joins a room an account hosts,
 *   unless the host is in it.
 * - An invite and a friend request: `notifyInvite`, `notifyFriendRequest`.
 */
import { duelTurn, occupant, type SeatColumns } from "@arcadeclub/core/duel";
import type { GameType } from "@arcadeclub/core/games";
import { fmt } from "@arcadeclub/core/i18n/format";
import { type Locale, messages } from "@arcadeclub/core/messages";
import {
	PUSH_AWAY_MS,
	PUSH_REPEAT_MS,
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

export type PushMessage = {
	to: string;
	title: string;
	body: string;
	data: { target: PushTarget };
	sound: "default";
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

/**
 * Queues `text` for every phone of `userId` when their `event` switch is on.
 * Resolves to whether anything was queued.
 */
async function send(
	ctx: MutationCtx,
	userId: string,
	event: PushEvent,
	target: PushTarget,
	text: Text,
) {
	if (!(await settingsOf(ctx, userId))[event]) return false;
	const phones = await ctx.db
		.query("pushTokens")
		.withIndex("by_user", (q) => q.eq("userId", userId))
		.collect();
	if (phones.length === 0) return false;
	const pushes: PushMessage[] = phones.map((phone) => ({
		to: phone.token,
		...text(phone.locale),
		data: { target },
		sound: "default",
	}));
	await ctx.scheduler.runAfter(0, internal.push.sendPush, { messages: pushes });
	return true;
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

function isAway(seat: Doc<"sessionParticipants">, now: number) {
	return now - seat.lastSeen > PUSH_AWAY_MS;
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

/** The seats the game waits on now: a table's (not on autopilot) or the board's. */
export async function waitingSeats(
	ctx: ReadCtx,
	session: Doc<"gameSessions">,
): Promise<ParticipantId[]> {
	const { gameType } = session;
	if (gameType === "card-games" || gameType === "dice-games") {
		const table = await findGameState(ctx, gameType, session._id);
		if (table?.status !== "playing" || !table.game) return [];
		return TABLE_ENGINES[gameType]
			.waitingOn(table.game as never)
			.flatMap((index) => {
				const seat = table.seats[index];
				return seat?.participantId && !seat.autopilot
					? [seat.participantId]
					: [];
			});
	}
	if (gameType !== "backgammon") return [];
	const board = await findGameState(ctx, gameType, session._id);
	if (!board) return [];
	const seats: readonly [string, string] = BACKGAMMON_DUEL.seats;
	const row = board as unknown as SeatColumns<string, ParticipantId> & {
		phase: string;
		activeColor: string;
	};
	// A double waits on the other player's answer, not the player to move.
	const offeredBy = board.cube?.offeredBy;
	if (offeredBy && board.phase !== "finished") {
		const answering = seats.find((color) => color !== offeredBy);
		const id = answering
			? occupant<string, ParticipantId>(row, answering)
			: null;
		return id ? [id] : [];
	}
	const mover = occupant<string, ParticipantId>(row, board.activeColor);
	return mover && duelTurn(seats, row, mover).ok ? [mover] : [];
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
	let lookAgain: number | null = null;
	for (const id of await waitingSeats(ctx, session)) {
		const seat = await ctx.db.get(id);
		if (!seat?.userId || seat.kickedAt) continue;
		if (!isAway(seat, now)) {
			const goesAway = seat.lastSeen + PUSH_AWAY_MS + CHECK_SLACK_MS;
			lookAgain = lookAgain === null ? goesAway : Math.min(lookAgain, goesAway);
			continue;
		}
		const { userId } = seat;
		if (!(await settingsOf(ctx, userId)).turn) continue;
		if (!(await takeRepeatSlot(ctx, userId, sessionId, "turn", now))) continue;
		await send(
			ctx,
			userId,
			"turn",
			{ kind: "game", gameType, sessionId },
			(locale) => ({
				title: pushCopy(locale).turnTitle,
				body: fmt(pushCopy(locale).turnBody, {
					game: gameName(locale, gameType),
				}),
			}),
		);
	}
	return lookAgain;
}

// ---------------------------------------------------------------------------
// Rooms, invites and friends

/**
 * Someone new joined `session`: its host hears of it when the host is an
 * account, away from the room, and has not heard of a join here in the last
 * `PUSH_REPEAT_MS`.
 */
export async function notifyRoomJoin(
	ctx: MutationCtx,
	session: Doc<"gameSessions">,
	joinerName: string,
) {
	if (!PUSH_ROOM_GAME_TYPES.has(session.gameType)) return;
	const host = session.hostParticipantId
		? await ctx.db.get(session.hostParticipantId)
		: null;
	if (!host?.userId || host.kickedAt) return;
	const now = Date.now();
	if (!isAway(host, now)) return;
	const { userId } = host;
	if (!(await settingsOf(ctx, userId)).roomJoin) return;
	if (!(await takeRepeatSlot(ctx, userId, session._id, "roomJoin", now)))
		return;
	const { gameType } = session;
	await send(
		ctx,
		userId,
		"roomJoin",
		{ kind: "game", gameType, sessionId: session._id },
		(locale) => ({
			title: fmt(pushCopy(locale).roomJoinTitle, { name: joinerName }),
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
		toUserId,
		"invite",
		{ kind: "invite", code: joinCode },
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
	await send(ctx, toUserId, "friendRequest", { kind: "friends" }, (locale) => ({
		title: pushCopy(locale).friendRequestTitle,
		body: fmt(pushCopy(locale).friendRequestBody, { name: fromName }),
	}));
}
