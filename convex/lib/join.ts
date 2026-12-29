import type { GameType } from "@arcadeclub/core/games";
import {
	MAX_ROOM_PARTICIPANTS,
	normalizeJoinCode,
} from "@arcadeclub/core/sessions";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { getOptionalUserId } from "./auth";
import {
	DUELS,
	type Duel,
	type DuelGame,
	type JoinClient,
	needsCubeUpdate,
	seatChallenger,
} from "./duel";
import { gameError } from "./errors";
import {
	insertParticipant,
	isGuestRowOf,
	listParticipants,
	markConnected,
	requireGuestProof,
} from "./gameSession";
import { notifyRoomJoin } from "./push";
import { claimSeatOnJoin, type TableGameType } from "./tableSeats";

type ParticipantId = Id<"sessionParticipants">;

/** The session behind an invite, or null once it has closed. A token wins over a code. */
export async function findOpenSession(
	ctx: QueryCtx | MutationCtx,
	invite: { joinCode?: string; shareToken?: string },
) {
	const { joinCode, shareToken } = invite;
	let session: Doc<"gameSessions"> | null = null;
	if (shareToken) {
		session = await ctx.db
			.query("gameSessions")
			.withIndex("by_shareToken", (q) => q.eq("shareToken", shareToken))
			.unique();
	} else if (joinCode) {
		const normalized = normalizeJoinCode(joinCode);
		session = await ctx.db
			.query("gameSessions")
			.withIndex("by_joinCode", (q) => q.eq("joinCode", normalized))
			.unique();
	}
	if (
		!session ||
		session.status === "completed" ||
		session.status === "cancelled"
	) {
		return null;
	}
	return session;
}

/**
 * Lets a caller into a session past its auth policy, kicks, lock and
 * participant cap. This identity's existing row is reclaimed (and with it, its
 * seat), not duplicated, and never counts against the cap; kicked rows do.
 * `isNew` says whether this caller came in for the first time.
 */
async function admitParticipant(
	ctx: MutationCtx,
	session: Doc<"gameSessions">,
	args: { displayName: string; guestId?: string; asSpectator?: boolean },
): Promise<{ participantId: ParticipantId; isNew: boolean }> {
	const userId = await getOptionalUserId(ctx);
	if (session.authPolicy === "signedInRequired" && !userId) {
		throw gameError("signInToJoin");
	}
	requireGuestProof(userId, args.guestId);
	const participants = await listParticipants(ctx, session._id);
	const existing = participants.find(
		(participant) =>
			(userId && participant.userId === userId) ||
			(!userId && isGuestRowOf(participant, args.guestId)),
	);
	if (existing?.kickedAt) {
		throw gameError("removedByHost");
	}
	if (existing) {
		await markConnected(ctx, existing._id);
		return { participantId: existing._id, isNew: false };
	}
	if (session.locked) {
		throw gameError("roomLocked");
	}
	if (participants.length >= MAX_ROOM_PARTICIPANTS) {
		throw gameError("roomFull");
	}
	const participantId = await insertParticipant(ctx, {
		sessionId: session._id,
		userId,
		guestId: args.guestId,
		displayName: args.displayName,
		role: args.asSpectator ? "watcher" : "player",
	});
	return { participantId, isNew: true };
}

/** How a joiner came in: a room code (with a card seat secret, if any) or a share link. */
type JoinRoute =
	| { via: "joinCode"; seatSecret: string | undefined }
	| { via: "shareToken"; client: JoinClient };

/**
 * What a game does when someone other than a spectator joins. Routes differ:
 * a duel seats only share-link joiners, and a card table seats only room-code
 * joiners, who alone hold a seat secret. Resolves to whether this joiner now
 * holds a seat secret's seat.
 */
type OnJoin = (
	ctx: MutationCtx,
	session: Doc<"gameSessions">,
	participantId: ParticipantId,
	route: JoinRoute,
) => Promise<boolean>;

function seatChallengerByShareToken<Seat extends string>(
	duel: Duel<Seat>,
): OnJoin {
	return async (ctx, session, participantId, route) => {
		if (route.via === "shareToken") {
			await seatChallenger(ctx, duel, session, participantId, route.client);
		}
		return false;
	};
}

const DUEL_ON_JOIN = Object.fromEntries(
	DUELS.map((duel) => [duel.gameType, seatChallengerByShareToken(duel)]),
) as Record<DuelGame, OnJoin>;

/** A table game seats only room-code joiners, who alone hold a seat secret. */
function claimTableSeat(gameType: TableGameType): OnJoin {
	return async (ctx, session, participantId, route) =>
		route.via === "joinCode"
			? await claimSeatOnJoin(
					ctx,
					gameType,
					session,
					participantId,
					route.seatSecret,
				)
			: false;
}

const ON_JOIN: Partial<Record<GameType, OnJoin>> = {
	...DUEL_ON_JOIN,
	"card-games": claimTableSeat("card-games"),
	"dice-games": claimTableSeat("dice-games"),
};

/**
 * Joins the session behind an invite: admits the caller, then lets the game
 * seat them. A closed or unknown room code is `roomNotFound`, a share link
 * `gameUnavailable`.
 */
export async function joinSession(
	ctx: MutationCtx,
	invite: { joinCode: string } | { shareToken: string },
	args: {
		displayName: string;
		guestId?: string;
		asSpectator?: boolean;
		seatSecret?: string;
		supportsDoublingCube?: boolean;
	},
) {
	const session = await findOpenSession(ctx, invite);
	const route: JoinRoute =
		"shareToken" in invite
			? {
					via: "shareToken",
					client: { supportsDoublingCube: args.supportsDoublingCube },
				}
			: { via: "joinCode", seatSecret: args.seatSecret };
	if (!session) {
		throw gameError(
			route.via === "joinCode" ? "roomNotFound" : "gameUnavailable",
		);
	}
	const { participantId, isNew } = await admitParticipant(ctx, session, args);
	// Watching skips the game's seating, but would still hand back a seat the
	// account already plays in: a client that cannot play the game gets none.
	if (
		args.asSpectator &&
		route.via === "shareToken" &&
		(await ctx.db.get(participantId))?.role !== "watcher" &&
		(await needsCubeUpdate(ctx, session._id, route.client))
	) {
		throw gameError("updateToPlayCube");
	}
	const onJoin = ON_JOIN[session.gameType];
	const before = await ctx.db.get(participantId);
	const seatClaimed =
		!args.asSpectator &&
		((await onJoin?.(ctx, session, participantId, route)) ?? false);
	// The host hears when someone starts to play: takes a table seat, takes a
	// duel's other side, or comes into a lobby as a player. A watcher, and
	// someone back in a place they already had, is no news.
	const joined = await ctx.db.get(participantId);
	const { gameType } = session;
	const startedPlaying =
		gameType === "card-games" || gameType === "dice-games"
			? seatClaimed
			: gameType in DUEL_ON_JOIN
				? before?.seat === undefined && joined?.seat !== undefined
				: isNew && joined?.role === "player" && session.status === "lobby";
	if (!args.asSpectator && startedPlaying && joined) {
		await notifyRoomJoin(ctx, session, joined.displayName);
	}
	return {
		sessionId: session._id,
		participantId,
		gameType: session.gameType,
		seatClaimed,
	};
}
