import {
	COACH_GAMES,
	type CoachGame,
	coachGameOf,
} from "@arcadeclub/core/coach";
import {
	GAME_SESSION_POLICY,
	type SessionGameType,
	seatsCarrySecret,
} from "@arcadeclub/core/games";
import {
	isJoinCodeLike,
	MAX_TITLE_LENGTH,
	normalizeJoinCode,
} from "@arcadeclub/core/sessions";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { getOptionalUserId } from "./lib/auth";
import { needsCubeUpdate } from "./lib/duel";
import { gameError } from "./lib/errors";
import {
	cancelSession,
	findAccountParticipant,
	findOwnParticipant,
	isCaller,
	kickParticipant as kick,
	listParticipants,
	markConnected,
	publicParticipants,
	publicSession,
	requireHost,
} from "./lib/gameSession";
import { trackGuestHost } from "./lib/guestRooms";
import { createHostedSession } from "./lib/hostedSession";
import { findOpenSession, joinSession } from "./lib/join";
import { literals } from "./lib/validators";
import { isPartyGame, PARTY_GAMES } from "./reactions";
import {
	authPolicyValidator,
	gameTypeValidator,
	joinModeValidator,
} from "./schema";

// Installed mobile builds call this: remove once no installed build predates backgammon.create and hitster.create.
export const create = mutation({
	args: {
		gameType: gameTypeValidator,
		joinMode: joinModeValidator,
		authPolicy: authPolicyValidator,
		title: v.string(),
		displayName: v.string(),
		guestId: v.optional(v.string()),
	},
	handler: async (ctx, args) => {
		// A card or dice table needs its host's seat secret from the first
		// moment, so only its own `createTable` creates one.
		if (seatsCarrySecret(args.gameType)) {
			throw gameError("gameUnavailable");
		}
		// Installed builds host only signed in here; a guest only plays a solo
		// game, never a room of a game without its state (APP-1285).
		if (
			!(await getOptionalUserId(ctx)) &&
			(args.joinMode !== "solo" ||
				GAME_SESSION_POLICY[args.gameType as SessionGameType]?.joinMode !==
					"solo")
		) {
			throw gameError("signInToHost");
		}
		const { session, participantId } = await createHostedSession(ctx, args);
		return {
			sessionId: session._id,
			participantId,
			joinCode: session.joinCode,
		};
	},
});

/**
 * The game behind an invite, without joining it, so a client can turn away a
 * game it cannot play before claiming a seat. Null when the invite is not open.
 */
export const inviteGameType = query({
	args: {
		joinCode: v.optional(v.string()),
		shareToken: v.optional(v.string()),
	},
	handler: async (ctx, args) => {
		const session = await findOpenSession(ctx, args);
		return session ? session.gameType : null;
	},
});

const SCREEN_CODE_MAX_INPUT = 32;

/**
 * The party room a TV screen shows for this code, without joining it (APP-1234).
 * A finished room still shows, since Play again reopens it under the same code;
 * a cancelled room, another game or an unknown code is null.
 */
export const screenByCode = query({
	args: { joinCode: v.string() },
	returns: v.union(
		v.null(),
		v.object({
			sessionId: v.id("gameSessions"),
			gameType: literals(PARTY_GAMES),
		}),
	),
	handler: async (ctx, { joinCode }) => {
		// Typed on a TV remote, spaces and dashes allowed; anything this long is not a code.
		if (joinCode.length > SCREEN_CODE_MAX_INPUT) {
			return null;
		}
		const normalized = normalizeJoinCode(joinCode);
		if (!isJoinCodeLike(normalized)) {
			return null;
		}
		const session = await ctx.db
			.query("gameSessions")
			.withIndex("by_joinCode", (q) => q.eq("joinCode", normalized))
			.unique();
		if (
			!session ||
			session.status === "cancelled" ||
			!isPartyGame(session.gameType)
		) {
			return null;
		}
		return { sessionId: session._id, gameType: session.gameType };
	},
});

export const joinByCode = mutation({
	args: {
		joinCode: v.string(),
		displayName: v.string(),
		guestId: v.optional(v.string()),
		asSpectator: v.optional(v.boolean()),
		seatSecret: v.optional(v.string()),
	},
	handler: async (ctx, { joinCode, ...args }) =>
		await joinSession(ctx, { joinCode }, args),
});

export const joinByToken = mutation({
	args: {
		shareToken: v.string(),
		displayName: v.string(),
		guestId: v.optional(v.string()),
		asSpectator: v.optional(v.boolean()),
		// Left out by installed builds that predate the cube: they are not seated in a cube game.
		supportsDoublingCube: v.optional(v.boolean()),
	},
	handler: async (ctx, { shareToken, ...args }) =>
		await joinSession(ctx, { shareToken }, args),
});

export const getBundle = query({
	args: { sessionId: v.id("gameSessions") },
	handler: async (ctx, args) => {
		const session = await ctx.db.get(args.sessionId);
		if (!session) {
			return null;
		}
		const participants = await listParticipants(ctx, args.sessionId);
		return {
			session: publicSession(session),
			participants: publicParticipants(participants),
		};
	},
});

/**
 * Which participant the caller is in this session. The seat a client holds
 * wins while it is provably the caller's; otherwise a signed-in caller gets
 * their account's own row back, so signing out and in, a new tab or another
 * account joining on this device does not cost them their seat. Null when
 * neither: a guest's seat is only ever the one their client holds. Also null
 * for a player's seat in a game the client cannot play (`needsCubeUpdate`).
 */
export const ownSeat = query({
	args: {
		sessionId: v.id("gameSessions"),
		// A string, not an id: a client's stored value may be anything.
		participantId: v.optional(v.string()),
		guestId: v.optional(v.string()),
		// Left out by installed builds that predate the cube: they get no
		// player's seat in a cube game, and the join flow asks them to update.
		supportsDoublingCube: v.optional(v.boolean()),
	},
	handler: async (
		ctx,
		{ sessionId, participantId, guestId, supportsDoublingCube },
	) => {
		const held =
			participantId && ctx.db.normalizeId("sessionParticipants", participantId);
		const own =
			(held &&
				(await findOwnParticipant(ctx, {
					sessionId,
					participantId: held,
					guestId,
				}))) ||
			(await findAccountParticipant(ctx, sessionId));
		if (
			own &&
			own.role !== "watcher" &&
			(await needsCubeUpdate(ctx, sessionId, { supportsDoublingCube }))
		) {
			return null;
		}
		return own?._id ?? null;
	},
});

/**
 * Every session the signed-in user has participated in (hosted or joined),
 * newest first, with the caller's own participant row attached. A guest has
 * none: a live subscription re-runs when the session drops, before the client
 * skips it, and must not throw then.
 */
export const listParticipation = query({
	args: {},
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return [];
		const participations = await ctx.db
			.query("sessionParticipants")
			.withIndex("by_user", (q) => q.eq("userId", userId))
			.collect();
		const rows = [];
		for (const participant of participations.slice(-100)) {
			const session = await ctx.db.get(participant.sessionId);
			if (session) {
				rows.push({ session, participant });
			}
		}
		rows.sort((a, b) => b.session._creationTime - a.session._creationTime);
		return rows;
	},
});

/**
 * The coached games (Pesten, Yatzy, Backgammon) the signed-in account has
 * played to the end, from its latest 100 seats: the first-game coach leaves
 * those players be. A guest has none.
 */
export const finishedCoachGames = query({
	args: {},
	returns: v.array(literals(COACH_GAMES)),
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return [];
		const participations = await ctx.db
			.query("sessionParticipants")
			.withIndex("by_user", (q) => q.eq("userId", userId))
			.order("desc")
			.take(100);
		const games = new Set<CoachGame>();
		for (const participant of participations) {
			if (participant.role === "watcher") continue;
			const session = await ctx.db.get(participant.sessionId);
			if (session?.status !== "completed") continue;
			const table =
				session.gameType === "card-games" || session.gameType === "dice-games"
					? await ctx.db
							.query("cardGameStates")
							.withIndex("by_session", (q) => q.eq("sessionId", session._id))
							.first()
					: null;
			const game = coachGameOf(session.gameType, table?.gameId ?? null);
			if (game) games.add(game);
			if (games.size === COACH_GAMES.length) break;
		}
		return [...games];
	},
});

/** Marks a seat as still there, and tells the caller the server's time. */
export const heartbeat = mutation({
	args: {
		participantId: v.id("sessionParticipants"),
		guestId: v.optional(v.string()),
	},
	handler: async (ctx, args) => {
		const participant = await ctx.db.get(args.participantId);
		if (!participant || !(await isCaller(ctx, participant, args.guestId))) {
			throw gameError("participantNotFound");
		}
		await markConnected(ctx, args.participantId);
		// The caller's clock can be off; `lastSeen` is stamped with this one.
		return { serverNow: Date.now() };
	},
});

/** The host's seat that every moderation call names, as `requireHost` reads it. */
function hostSeat(args: {
	sessionId: Id<"gameSessions">;
	hostParticipantId: Id<"sessionParticipants">;
	guestId?: string;
}) {
	return {
		sessionId: args.sessionId,
		participantId: args.hostParticipantId,
		guestId: args.guestId,
	};
}

export const kickParticipant = mutation({
	args: {
		sessionId: v.id("gameSessions"),
		hostParticipantId: v.id("sessionParticipants"),
		guestId: v.optional(v.string()),
		targetParticipantId: v.id("sessionParticipants"),
	},
	handler: async (ctx, args) => {
		await requireHost(ctx, hostSeat(args));
		if (args.targetParticipantId === args.hostParticipantId) {
			throw gameError("hostCannotKickSelf");
		}
		const target = await ctx.db.get(args.targetParticipantId);
		if (!target || target.sessionId !== args.sessionId) {
			throw gameError("participantNotFound");
		}
		await kick(ctx, args.targetParticipantId);
	},
});

export const setLocked = mutation({
	args: {
		sessionId: v.id("gameSessions"),
		hostParticipantId: v.id("sessionParticipants"),
		guestId: v.optional(v.string()),
		locked: v.boolean(),
	},
	handler: async (ctx, args) => {
		await requireHost(ctx, hostSeat(args));
		await ctx.db.patch(args.sessionId, { locked: args.locked });
	},
});

export const rename = mutation({
	args: {
		sessionId: v.id("gameSessions"),
		hostParticipantId: v.id("sessionParticipants"),
		guestId: v.optional(v.string()),
		title: v.string(),
	},
	handler: async (ctx, args) => {
		await requireHost(ctx, hostSeat(args));
		const title = args.title.trim();
		if (!title || title.length > MAX_TITLE_LENGTH) {
			throw gameError("titleLength");
		}
		await ctx.db.patch(args.sessionId, { title });
	},
});

export const transferHost = mutation({
	args: {
		sessionId: v.id("gameSessions"),
		hostParticipantId: v.id("sessionParticipants"),
		guestId: v.optional(v.string()),
		targetParticipantId: v.id("sessionParticipants"),
	},
	handler: async (ctx, args) => {
		const session = await requireHost(ctx, hostSeat(args));
		// A finished quiz never reopens: its host is the one who ran it.
		if (session.gameType === "live-quiz" && session.status === "completed") {
			throw gameError("gameAlreadyFinished");
		}
		const target = await ctx.db.get(args.targetParticipantId);
		if (
			!target ||
			target.sessionId !== args.sessionId ||
			target.kickedAt ||
			target._id === args.hostParticipantId
		) {
			throw gameError("participantNotFound");
		}
		const former = await ctx.db.get(args.hostParticipantId);
		// The "host" seat moves with the role; a game seat (a team) stays put.
		const movesSeat = former?.seat === "host";
		await ctx.db.patch(args.targetParticipantId, {
			role: "host",
			...(movesSeat && target.seat === undefined ? { seat: "host" } : {}),
		});
		await ctx.db.patch(args.hostParticipantId, {
			role: "player",
			...(movesSeat ? { seat: undefined } : {}),
		});
		await ctx.db.patch(session._id, {
			hostParticipantId: args.targetParticipantId,
			hostUserId: target.userId ?? session.hostUserId,
		});
		// A guest who takes over hosting takes the guest limits with it (APP-1285).
		const moved = await ctx.db.get(session._id);
		if (moved) {
			await trackGuestHost(ctx, moved);
		}
	},
});

/** The host calls off a game still in its waiting room. */
export const cancel = mutation({
	args: {
		sessionId: v.id("gameSessions"),
		hostParticipantId: v.id("sessionParticipants"),
		guestId: v.optional(v.string()),
	},
	handler: async (ctx, args) => {
		const session = await requireHost(ctx, hostSeat(args));
		await cancelSession(ctx, session, Date.now());
	},
});
