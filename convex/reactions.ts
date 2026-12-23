/**
 * Party-room reactions (APP-1234). A player in a Music Timeline or Beat the
 * Clock room taps an emoji; every phone and TV reads the room's latest few.
 * One reaction per player per `REACTION_COOLDOWN_MS`, and nobody reacts while
 * they can see a secret the room cannot (the DJ's song, the clock's words).
 */
import { clockRole, holdsClockWords } from "@arcadeclub/core/beat-the-clock";
import {
	REACTION_EMOJI,
	REACTION_KEEP_MS,
	REACTION_MAX_ON_SCREEN,
	type ReactionResult,
	reactionCoolingDown,
} from "@arcadeclub/core/reactions";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
	internalMutation,
	type MutationCtx,
	mutation,
	query,
} from "./_generated/server";
import { toRules } from "./beatTheClock";
import { gameError } from "./lib/errors";
import {
	findGameState,
	requireOwnParticipant,
	seatArgs,
} from "./lib/gameSession";
import { literals } from "./lib/validators";

/** The games whose rooms have a reaction tray and a TV screen. */
export const PARTY_GAMES = ["hitster", "beat-the-clock"] as const;

const REACTION_RESULTS = [
	"sent",
	"cooldown",
	"secret",
] as const satisfies readonly ReactionResult[];

type PartyGame = (typeof PARTY_GAMES)[number];

export function isPartyGame(gameType: string): gameType is PartyGame {
	return (PARTY_GAMES as readonly string[]).includes(gameType);
}

/**
 * Whether this player can see something the room may not yet: the host of a
 * Music Timeline round while its song plays, or whoever has seen Beat the
 * Clock's words while the room has not, a pause included.
 */
async function holdsSecret(
	ctx: MutationCtx,
	session: Doc<"gameSessions">,
	participant: Doc<"sessionParticipants">,
) {
	if (session.gameType === "hitster") {
		const state = await findGameState(ctx, "hitster", session._id);
		return (
			state?.phase === "nowPlaying" &&
			state.currentCardId !== undefined &&
			session.hostParticipantId === participant._id
		);
	}
	const doc = await findGameState(ctx, "beat-the-clock", session._id);
	if (!doc) {
		return false;
	}
	const state = toRules(doc);
	const role = clockRole(
		state,
		participant._id,
		participant.role === "watcher",
	);
	return holdsClockWords(state, role);
}

export const send = mutation({
	args: { ...seatArgs, emoji: literals(REACTION_EMOJI) },
	returns: literals(REACTION_RESULTS),
	handler: async (ctx, { emoji, ...seat }): Promise<ReactionResult> => {
		const participant = await requireOwnParticipant(ctx, seat);
		const session = await ctx.db.get(seat.sessionId);
		if (!session || !isPartyGame(session.gameType)) {
			throw gameError("gameUnavailable");
		}
		const now = Date.now();
		const last = await ctx.db
			.query("sessionReactions")
			.withIndex("by_participant", (q) =>
				q.eq("participantId", participant._id),
			)
			.order("desc")
			.first();
		if (reactionCoolingDown(last?.sentAt, now)) {
			return "cooldown";
		}
		if (await holdsSecret(ctx, session, participant)) {
			return "secret";
		}
		await ctx.db.insert("sessionReactions", {
			sessionId: session._id,
			participantId: participant._id,
			emoji,
			sentAt: now,
		});
		return "sent";
	},
});

/**
 * The room's latest reactions, newest first. Public, like the room's player
 * list: the TV reads it signed out. Clients show a reaction once, when it
 * first arrives, so a reload never replays old ones.
 */
export const recent = query({
	args: { sessionId: v.id("gameSessions") },
	returns: v.array(
		v.object({
			_id: v.id("sessionReactions"),
			participantId: v.id("sessionParticipants"),
			emoji: literals(REACTION_EMOJI),
			sentAt: v.number(),
		}),
	),
	handler: async (ctx, { sessionId }) => {
		const rows = await ctx.db
			.query("sessionReactions")
			.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
			.order("desc")
			.take(REACTION_MAX_ON_SCREEN);
		return rows.map(({ _id, participantId, emoji, sentAt }) => ({
			_id,
			participantId,
			emoji,
			sentAt,
		}));
	},
});

/**
 * The server's time, for a screen that holds no seat and so gets no heartbeat
 * replies (the TV): it judges how old an arriving reaction is by this clock.
 * A mutation, so the answer is never a cached one.
 */
export const clock = mutation({
	args: {},
	returns: v.number(),
	handler: async () => Date.now(),
});

const CLEAN_UP_BATCH = 500;

/** Deletes reactions older than `REACTION_KEEP_MS`, a batch at a time. */
export const cleanUp = internalMutation({
	args: {},
	handler: async (ctx) => {
		const cutoff = Date.now() - REACTION_KEEP_MS;
		const old = await ctx.db
			.query("sessionReactions")
			.withIndex("by_sentAt", (q) => q.lt("sentAt", cutoff))
			.take(CLEAN_UP_BATCH);
		for (const row of old) {
			await ctx.db.delete(row._id);
		}
		if (old.length === CLEAN_UP_BATCH) {
			await ctx.scheduler.runAfter(0, internal.reactions.cleanUp, {});
		}
	},
});
