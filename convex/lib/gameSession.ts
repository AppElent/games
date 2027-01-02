import type { GameErrorCode } from "@arcadeclub/core/errors";
import {
	GAME_SESSION_POLICY,
	type GameType,
	type SessionGameType,
} from "@arcadeclub/core/games";
import {
	isUnguessableGuestId,
	MAX_PLAYER_NAME_LENGTH,
	trimToLength,
} from "@arcadeclub/core/sessions";
import { type ObjectType, v } from "convex/values";
import type { Doc, Id, TableNames } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { getOptionalUserId } from "./auth";
import { gameError } from "./errors";
import { trackGuestHost } from "./guestRooms";
import { recordPlayedGame } from "./playedGames";
import { avatarFields, findProfile, seatOwner } from "./profiles";
import { deleteRoomInvites } from "./roomInvites";

type ReadCtx = QueryCtx | MutationCtx;
type SessionId = Id<"gameSessions">;
type ParticipantId = Id<"sessionParticipants">;

/**
 * The only map from a game to its state table. Word Links and Squad Surge play
 * locally, so they have none.
 */
const STATE_TABLES = {
	backgammon: "backgammonGameStates",
	"beat-the-clock": "beatTheClockStates",
	"bluff-dice": "bluffDiceStates",
	"card-games": "cardGameStates",
	// Dice tables share the card tables' storage (ADR 0003).
	"dice-games": "cardGameStates",
	chess: "chessGameStates",
	"connect-four": "connectFourStates",
	hitster: "hitsterGameStates",
	"live-quiz": "liveQuizStates",
	"signal-words": "signalWordsStates",
	sudoku: "sudokuStates",
} as const satisfies Record<SessionGameType, TableNames>;

export type StateTable = (typeof STATE_TABLES)[SessionGameType];

/** A game's state row, or null. Reads no session, so a query can use it too. */
export async function findGameState<G extends SessionGameType>(
	ctx: ReadCtx,
	gameType: G,
	sessionId: SessionId,
): Promise<Doc<(typeof STATE_TABLES)[G]> | null> {
	// The query builder cannot follow a table name that is still a type
	// parameter. Every state table has this same index.
	const state = await ctx.db
		.query(STATE_TABLES[gameType] as "sudokuStates")
		.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
		.unique();
	return state as Doc<(typeof STATE_TABLES)[G]> | null;
}

function isSessionGame(
	gameType: Doc<"gameSessions">["gameType"],
): gameType is SessionGameType {
	return gameType in GAME_SESSION_POLICY;
}

/**
 * The latest sign of play in a session: made, started, its game state's last
 * change, or a heartbeat from one of these seats.
 */
export async function lastActivityAt(
	ctx: ReadCtx,
	session: Doc<"gameSessions">,
	seats: readonly Doc<"sessionParticipants">[],
) {
	const state = isSessionGame(session.gameType)
		? await findGameState(ctx, session.gameType, session._id)
		: null;
	return Math.max(
		session._creationTime,
		session.startedAt ?? 0,
		state && "updatedAt" in state ? state.updatedAt : 0,
		...seats.map((seat) => seat.lastSeen),
	);
}

/**
 * A participant row as anyone in the session may see it, a signed-out TV
 * included. The guest id stays out: it is a guest's proof of their seats (see
 * `requireOwnParticipant`). The account id stays out too: no client needs it.
 */
export function publicParticipants(participants: Doc<"sessionParticipants">[]) {
	return participants.map(
		({ guestId: _guestId, userId: _userId, ...participant }) => participant,
	);
}

/** A session as anyone may see it: without the host's account id. */
export function publicSession(session: Doc<"gameSessions">) {
	const { hostUserId: _hostUserId, ...shown } = session;
	return shown;
}

/**
 * What every `getBundle` starts from: the session, everyone in it and the
 * game's state. Null when the session does not exist.
 */
export async function loadBundle<G extends SessionGameType>(
	ctx: ReadCtx,
	gameType: G,
	sessionId: SessionId,
) {
	const session = await ctx.db.get(sessionId);
	if (!session) {
		return null;
	}
	const participants = publicParticipants(
		await listParticipants(ctx, sessionId),
	);
	const state = await findGameState(ctx, gameType, sessionId);
	return { session: publicSession(session), participants, state };
}

/** The session if it exists and plays this game; `notFound` otherwise. */
export async function loadSession(
	ctx: ReadCtx,
	gameType: GameType,
	sessionId: SessionId,
	notFound: GameErrorCode = "gameNotFound",
) {
	const session = await ctx.db.get(sessionId);
	if (!session || session.gameType !== gameType) {
		throw gameError(notFound);
	}
	return session;
}

/** Session and state, both required: what nearly every game mutation starts with. */
export async function loadGame<G extends SessionGameType>(
	ctx: ReadCtx,
	gameType: G,
	sessionId: SessionId,
) {
	const session = await loadSession(ctx, gameType, sessionId);
	const state = await findGameState(ctx, gameType, sessionId);
	if (!state) {
		throw gameError("gameNotFound");
	}
	return { session, state };
}

/** Every row of a session: watchers and kicked players included. */
export async function listParticipants(ctx: ReadCtx, sessionId: SessionId) {
	return await ctx.db
		.query("sessionParticipants")
		.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
		.collect();
}

/** The signed-in caller's own row in this session, not kicked; null for a guest or a stranger. */
export async function findAccountParticipant(
	ctx: ReadCtx,
	sessionId: SessionId,
) {
	const userId = await getOptionalUserId(ctx);
	if (!userId) {
		return null;
	}
	const participants = await listParticipants(ctx, sessionId);
	return (
		participants.find(
			(participant) => participant.userId === userId && !participant.kickedAt,
		) ?? null
	);
}

/** Everyone not kicked, watchers included. */
async function listActivePlayers(ctx: ReadCtx, sessionId: SessionId) {
	const participants = await listParticipants(ctx, sessionId);
	return participants.filter((participant) => !participant.kickedAt);
}

/** Everyone playing, oldest first: no watchers and nobody the host removed. */
export async function listPlayers(ctx: ReadCtx, sessionId: SessionId) {
	const participants = await listActivePlayers(ctx, sessionId);
	return participants.filter((participant) => participant.role !== "watcher");
}

/**
 * Everyone but watchers, oldest first. A kicked player is still listed: bluff
 * dice deals them in, and its tests pin that.
 */
export async function listPlayersIncludingKicked(
	ctx: ReadCtx,
	sessionId: SessionId,
) {
	const participants = await listParticipants(ctx, sessionId);
	return participants.filter((participant) => participant.role !== "watcher");
}

/**
 * A participant of this session who has not been kicked. Proves nothing about
 * the caller, since participant ids are public: a mutation acting for a seat
 * uses `requireOwnParticipant`.
 */
export async function requireParticipant(
	ctx: ReadCtx,
	sessionId: SessionId,
	participantId: ParticipantId,
	notInSession: GameErrorCode = "notInGame",
) {
	const participant = await ctx.db.get(participantId);
	if (
		!participant ||
		participant.sessionId !== sessionId ||
		participant.kickedAt
	) {
		throw gameError(notInSession);
	}
	return participant;
}

/**
 * What every call acting for a seat takes: the seat, and the guest id that
 * proves a guest's seat. A signed-in player's account is their proof.
 */
export const seatArgs = {
	sessionId: v.id("gameSessions"),
	participantId: v.id("sessionParticipants"),
	guestId: v.optional(v.string()),
};

export type SeatArgs = ObjectType<typeof seatArgs>;

/**
 * Whether this is a guest's row held by this guest id. The one place a guest id
 * is matched: an account's row never matches, even one that still carries the
 * guest id of the browser it joined from, so a guest sharing that browser can
 * never pass for the account. Nor does a guessable id, so a row stored with an
 * empty or short one before `requireGuestProof` is nobody's to act for.
 */
export function isGuestRowOf(
	participant: Pick<Doc<"sessionParticipants">, "userId" | "guestId">,
	guestId: string | undefined,
) {
	return (
		!participant.userId &&
		guestId !== undefined &&
		isUnguessableGuestId(guestId) &&
		participant.guestId === guestId
	);
}

/**
 * Refuses a signed-out caller without the random guest id every client makes.
 * It is the only proof of the row they host or join with: an empty or short
 * one could be matched by anyone who sends the same.
 */
export function requireGuestProof(
	userId: string | undefined,
	guestId: string | undefined,
) {
	if (!userId && !isUnguessableGuestId(guestId ?? "")) {
		throw gameError("guestIdInvalid");
	}
}

/**
 * Whether the caller is this participant: signed in as its account, or for a
 * guest's row, holding its guest id. A row with neither belongs to nobody.
 */
export async function isCaller(
	ctx: ReadCtx,
	participant: Doc<"sessionParticipants">,
	guestId: string | undefined,
) {
	if (participant.userId) {
		return participant.userId === (await getOptionalUserId(ctx));
	}
	return isGuestRowOf(participant, guestId);
}

/** The caller's own participant row in this session, not kicked; null otherwise. */
export async function findOwnParticipant(ctx: ReadCtx, seat: SeatArgs) {
	const participant = await ctx.db.get(seat.participantId);
	if (
		!participant ||
		participant.sessionId !== seat.sessionId ||
		participant.kickedAt ||
		!(await isCaller(ctx, participant, seat.guestId))
	) {
		return null;
	}
	return participant;
}

/**
 * The caller's own participant row in this session. Someone else's seat looks
 * exactly like one that is not in the game.
 */
export async function requireOwnParticipant(
	ctx: ReadCtx,
	seat: SeatArgs,
	notInSession: GameErrorCode = "notInGame",
) {
	const participant = await findOwnParticipant(ctx, seat);
	if (!participant) {
		throw gameError(notInSession);
	}
	return participant;
}

/**
 * Moves a session into play. Keeps the first start time; an active one stays
 * as it is. A cancelled one never starts: its players may still sit in the
 * waiting room.
 */
export async function startSession(
	ctx: MutationCtx,
	session: Doc<"gameSessions">,
	now: number,
) {
	if (session.status === "cancelled") {
		throw gameError("gameCancelled");
	}
	if (session.status === "active") {
		return;
	}
	await ctx.db.patch(session._id, {
		status: "active",
		startedAt: session.startedAt ?? now,
		endedAt: undefined,
	});
}

/**
 * Writes a game's terminal state and completes its session together, so neither
 * can happen without the other. Winners may include an empty seat. Records who
 * played it for recent players and deletes the room's invites.
 */
export async function finishSession<T extends StateTable>(
	ctx: MutationCtx,
	state: { _id: Id<T>; sessionId: SessionId },
	terminalPatch: Partial<Doc<T>>,
	outcome: { now: number; winners: (ParticipantId | undefined)[] },
) {
	await ctx.db.patch(state._id, terminalPatch as never);
	const active = await listActivePlayers(ctx, state.sessionId);
	await ctx.db.patch(state.sessionId, {
		status: "completed",
		endedAt: outcome.now,
		completedReason: "finished",
		participantCount: active.length,
		winnerParticipantIds: outcome.winners.filter((id) => id !== undefined),
	});
	await recordPlayedGame(ctx, state.sessionId);
	await deleteRoomInvites(ctx, state.sessionId);
}

/**
 * Calls off a game that has not started. It then refuses joins and starts,
 * leaves every player's Continue list and loses its invites. Cancelling twice
 * changes nothing.
 */
export async function cancelSession(
	ctx: MutationCtx,
	session: Doc<"gameSessions">,
	now: number,
) {
	if (session.status === "cancelled") {
		return;
	}
	if (session.status !== "lobby") {
		throw gameError("gameAlreadyStarted");
	}
	await ctx.db.patch(session._id, {
		status: "cancelled",
		endedAt: now,
		completedReason: "cancelled",
	});
	await deleteRoomInvites(ctx, session._id);
}

/**
 * Refuses a move in a cancelled session: called off by its host, or a guest
 * room closed for idling (APP-1285), whatever phase its game was left in.
 */
export function requireNotCancelled(session: Doc<"gameSessions">) {
	if (session.status === "cancelled") {
		throw gameError("gameCancelled");
	}
}

/**
 * Reverts a completed session back to active play (in-place rematch). The
 * finished game kept the avatars it was played with; the rematch takes each
 * returning player's current one.
 */
export async function reopenSession(ctx: MutationCtx, sessionId: SessionId) {
	const session = await ctx.db.get(sessionId);
	if (session) {
		// A guest's room reopens only as their one open room (APP-1285).
		await trackGuestHost(ctx, session);
	}
	await ctx.db.patch(sessionId, {
		status: "active",
		endedAt: undefined,
		completedReason: undefined,
		winnerParticipantIds: undefined,
	});
	for (const seat of await listParticipants(ctx, sessionId)) {
		const owner = seatOwner(seat.userId, seat.guestId);
		const profile = owner ? await findProfile(ctx, owner) : null;
		if (
			profile &&
			(profile.avatar !== seat.avatar || profile.hue !== seat.hue)
		) {
			await ctx.db.patch(seat._id, avatarFields(profile));
		}
	}
}

/**
 * The one shape of a new participant row. A signed-in caller stores no guest
 * id. The seat starts with its player's avatar and hue (APP-1233).
 */
export async function insertParticipant(
	ctx: MutationCtx,
	row: {
		sessionId: SessionId;
		userId: string | undefined;
		guestId: string | undefined;
		displayName: string;
		role: Doc<"sessionParticipants">["role"];
		seat?: string;
	},
) {
	const owner = seatOwner(row.userId, row.guestId);
	const profile = owner ? await findProfile(ctx, owner) : null;
	return await ctx.db.insert("sessionParticipants", {
		...row,
		...avatarFields(profile),
		displayName: trimToLength(row.displayName, MAX_PLAYER_NAME_LENGTH),
		guestId: row.userId ? undefined : row.guestId,
		connected: true,
		lastSeen: Date.now(),
	});
}

/** A participant is back, or still here. */
export async function markConnected(
	ctx: MutationCtx,
	participantId: ParticipantId,
) {
	await ctx.db.patch(participantId, { connected: true, lastSeen: Date.now() });
}

/**
 * Every kick looks the same on the row, whatever else the game does about it.
 * A second kick keeps the first time: whether a removal came before a game's
 * end decides its result (`removedBefore`).
 */
export async function kickParticipant(
	ctx: MutationCtx,
	participantId: ParticipantId,
) {
	const row = await ctx.db.get(participantId);
	await ctx.db.patch(participantId, {
		kickedAt: row?.kickedAt ?? Date.now(),
		connected: false,
	});
}

/**
 * Whether this seat is the host's. The seat must already be proven the
 * caller's own (`requireOwnParticipant`), or held with a card seat secret.
 */
export function requireHostByParticipantId(
	session: Doc<"gameSessions">,
	participantId: ParticipantId,
	notHost: GameErrorCode = "hostOnly",
) {
	if (session.hostParticipantId !== participantId) {
		throw gameError(notHost);
	}
}

/** The session, when the caller holds its host's seat. */
export async function requireHost(ctx: ReadCtx, seat: SeatArgs) {
	const session = await ctx.db.get(seat.sessionId);
	if (!session) {
		throw gameError("gameNotFound");
	}
	await requireParticipant(ctx, seat.sessionId, seat.participantId);
	requireHostByParticipantId(session, seat.participantId);
	await requireOwnParticipant(ctx, seat, "hostOnly");
	return session;
}

/**
 * Moves hosting from one seat to another of the same session: the role, the
 * creator's `seat: "host"` (a game seat such as a team stays put) and the
 * session's host. The guest limits follow the new host (`trackGuestHost`).
 */
export async function moveHost(
	ctx: MutationCtx,
	session: Doc<"gameSessions">,
	former: Doc<"sessionParticipants">,
	target: Doc<"sessionParticipants">,
) {
	const movesSeat = former.seat === "host";
	await ctx.db.patch(target._id, {
		role: "host",
		...(movesSeat && target.seat === undefined ? { seat: "host" } : {}),
	});
	await ctx.db.patch(former._id, {
		role: "player",
		...(movesSeat ? { seat: undefined } : {}),
	});
	await ctx.db.patch(session._id, {
		hostParticipantId: target._id,
		hostUserId: target.userId ?? session.hostUserId,
	});
	const moved = await ctx.db.get(session._id);
	if (moved) {
		await trackGuestHost(ctx, moved);
	}
}
