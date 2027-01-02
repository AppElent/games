import {
	getHitsterModeConfig,
	HITSTER_SPARE_TRACKS,
	HITSTER_TARGET_CARDS_RANGE,
	hitsterLivePreview,
	hitsterPlayerView,
} from "@arcadeclub/core/hitster";
import {
	getAppleMusicTrackUrl,
	getHitsterCard,
	getPlayableHitsterCards,
	getSpotifyTrackUrl,
} from "@arcadeclub/core/hitster-packs";
import { resolveHitsterReveal } from "@arcadeclub/core/hitster-reveal";
import {
	advanceHitsterRound,
	startHitsterGame,
} from "@arcadeclub/core/hitster-round";
import { isRemovedParticipant } from "@arcadeclub/core/sessions";
import { type ObjectType, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { gameError, rules } from "./lib/errors";
import {
	findGameState,
	findOwnParticipant,
	finishSession,
	listPlayers,
	loadBundle,
	loadSession,
	reopenSession,
	requireHost,
	requireNotCancelled,
	requireOwnParticipant,
	seatArgs,
	startSession,
} from "./lib/gameSession";
import {
	createdSession,
	createdSessionValidator,
	hostedSessionArgs,
	hostGame,
} from "./lib/hostedSession";
import { hitsterModeValidator, hitsterPlaybackModeValidator } from "./schema";

/** Hitster's state may not exist yet: `setup` creates it, and callers word its absence. */
async function getSessionAndState(
	ctx: MutationCtx,
	sessionId: Id<"gameSessions">,
) {
	const session = await loadSession(ctx, "hitster", sessionId);
	requireNotCancelled(session);
	const state = await findGameState(ctx, "hitster", sessionId);
	return { session, state };
}

function requireTimeline<T>(view: { myTimeline: T | undefined }) {
	if (!view.myTimeline) {
		throw gameError("timelineNotFound");
	}
	return view.myTimeline;
}

const gameConfigArgs = {
	mode: hitsterModeValidator,
	packId: v.string(),
	targetCards: v.number(),
	turnTimerSeconds: v.optional(v.number()),
	playbackMode: hitsterPlaybackModeValidator,
};

function checkedConfig(config: ObjectType<typeof gameConfigArgs>, now: number) {
	const playable = getPlayableHitsterCards(config.packId, config.playbackMode);
	if (playable.length < config.targetCards + HITSTER_SPARE_TRACKS) {
		throw gameError("notEnoughTracks");
	}
	if (
		config.targetCards < HITSTER_TARGET_CARDS_RANGE.min ||
		config.targetCards > HITSTER_TARGET_CARDS_RANGE.max
	) {
		throw gameError("targetCardsRange");
	}
	return {
		mode: config.mode,
		packId: config.packId,
		targetCards: config.targetCards,
		turnTimerSeconds: config.turnTimerSeconds,
		playbackMode: config.playbackMode,
		updatedAt: now,
	};
}

async function insertLobbyState(
	ctx: MutationCtx,
	sessionId: Id<"gameSessions">,
	config: ReturnType<typeof checkedConfig>,
) {
	return await ctx.db.insert("hitsterGameStates", {
		sessionId,
		...config,
		phase: "lobby",
		deck: [],
		roundNumber: 0,
		turnOrder: [],
		activeIndex: 0,
		timelines: [],
		tokens: [],
		stealClaims: [],
		createdAt: config.updatedAt,
	});
}

export const create = mutation({
	args: { ...hostedSessionArgs, ...gameConfigArgs },
	returns: createdSessionValidator,
	handler: async (ctx, args) => {
		const hosted = await hostGame(ctx, "hitster", args);
		await insertLobbyState(
			ctx,
			hosted.session._id,
			checkedConfig(args, Date.now()),
		);
		return createdSession(hosted);
	},
});

// Installed mobile builds call this: remove once no installed build predates hitster.create.
export const setup = mutation({
	args: {
		...seatArgs,
		...gameConfigArgs,
	},
	handler: async (ctx, args) => {
		const { session, state } = await getSessionAndState(ctx, args.sessionId);
		await requireHost(ctx, args);
		if (session.status !== "lobby") {
			throw gameError("gameAlreadyStarted");
		}
		const config = checkedConfig(args, Date.now());
		if (state) {
			await ctx.db.patch(state._id, config);
			return state._id;
		}
		return await insertLobbyState(ctx, args.sessionId, config);
	},
});

/** A fresh game for these players: a shuffled deck, one card each, starting tokens. */
function dealGame(
	state: Pick<Doc<"hitsterGameStates">, "mode" | "packId" | "playbackMode">,
	players: readonly Doc<"sessionParticipants">[],
	now: number,
) {
	const playable = getPlayableHitsterCards(state.packId, state.playbackMode);
	const dealt = rules(() =>
		startHitsterGame(
			state.mode,
			playable.map((card) => card.id),
			players.map((player) => player._id),
		),
	);
	return {
		...dealt,
		previewGap: undefined,
		roundStartedAt: now,
		updatedAt: now,
	};
}

export const start = mutation({
	args: seatArgs,
	handler: async (ctx, args) => {
		const { session, state } = await getSessionAndState(ctx, args.sessionId);
		await requireHost(ctx, args);
		if (state?.phase !== "lobby") {
			throw gameError("gameNotReady");
		}
		const players = await listPlayers(ctx, args.sessionId);
		const now = Date.now();
		await ctx.db.patch(state._id, dealGame(state, players, now));
		await startSession(ctx, session, now);
	},
});

/**
 * Host, after a game: the same room and settings from a new deck. Everyone
 * still in the room plays, including those who joined during the last game.
 */
export const playAgain = mutation({
	args: seatArgs,
	handler: async (ctx, args) => {
		const { session, state } = await getSessionAndState(ctx, args.sessionId);
		await requireHost(ctx, args);
		if (state?.phase !== "finished") {
			throw gameError("gameNotReady");
		}
		const players = await listPlayers(ctx, args.sessionId);
		await ctx.db.patch(state._id, {
			...dealGame(state, players, Date.now()),
			winnerParticipantId: undefined,
			coopResult: undefined,
		});
		await reopenSession(ctx, session._id);
	},
});

export const submitGuess = mutation({
	args: {
		...seatArgs,
		dropIndex: v.number(),
		artistGuess: v.optional(v.string()),
		titleGuess: v.optional(v.string()),
		yearGuess: v.optional(v.number()),
	},
	handler: async (ctx, args) => {
		const { state } = await getSessionAndState(ctx, args.sessionId);
		await requireOwnParticipant(ctx, args);
		if (state?.phase !== "nowPlaying") {
			throw gameError("guessesClosed");
		}
		const view = hitsterPlayerView(state, args.participantId);
		if (!view.isActive) {
			throw gameError("notYourTurn");
		}
		if (state.pendingGuess) {
			throw gameError("guessAlreadyLocked");
		}
		const timeline = requireTimeline(view);
		if (args.dropIndex < 0 || args.dropIndex > timeline.cardIds.length) {
			throw gameError("invalidDropPosition");
		}
		await ctx.db.patch(state._id, {
			pendingGuess: {
				participantId: args.participantId,
				dropIndex: args.dropIndex,
				artistGuess: args.artistGuess,
				titleGuess: args.titleGuess,
				yearGuess: args.yearGuess,
				submittedAt: Date.now(),
			},
			previewGap: undefined,
			updatedAt: Date.now(),
		});
	},
});

/**
 * The active player, before lock-in: the gap they are considering, so
 * spectators can follow it. Never a guess: it scores nothing and opens no
 * steal. `turnStartedAt` names the turn (its `roundStartedAt`); a write for
 * another turn, or after lock-in or the reveal, arrives late and is dropped.
 * `dropIndex` left out clears the preview.
 */
export const previewGap = mutation({
	args: {
		...seatArgs,
		turnStartedAt: v.number(),
		dropIndex: v.optional(v.number()),
	},
	returns: v.null(),
	handler: async (ctx, args) => {
		const { state } = await getSessionAndState(ctx, args.sessionId);
		await requireOwnParticipant(ctx, args);
		if (
			state?.phase !== "nowPlaying" ||
			state.roundStartedAt === undefined ||
			state.roundStartedAt !== args.turnStartedAt ||
			state.pendingGuess
		) {
			return null;
		}
		const view = hitsterPlayerView(state, args.participantId);
		if (!view.isActive) {
			throw gameError("notYourTurn");
		}
		const timeline = requireTimeline(view);
		const { dropIndex } = args;
		if (
			dropIndex !== undefined &&
			(!Number.isInteger(dropIndex) ||
				dropIndex < 0 ||
				dropIndex > timeline.cardIds.length)
		) {
			throw gameError("invalidDropPosition");
		}
		if (hitsterLivePreview(state)?.dropIndex === dropIndex) {
			return null;
		}
		await ctx.db.patch(state._id, {
			previewGap:
				dropIndex === undefined
					? undefined
					: {
							participantId: args.participantId,
							turnStartedAt: state.roundStartedAt,
							dropIndex,
							updatedAt: Date.now(),
						},
		});
		return null;
	},
});

export const submitSteal = mutation({
	args: {
		...seatArgs,
		dropIndex: v.number(),
		artistGuess: v.optional(v.string()),
		titleGuess: v.optional(v.string()),
		yearGuess: v.optional(v.number()),
	},
	handler: async (ctx, args) => {
		const { state } = await getSessionAndState(ctx, args.sessionId);
		await requireOwnParticipant(ctx, args);
		if (state?.phase !== "nowPlaying") {
			throw gameError("stealsClosed");
		}
		const config = getHitsterModeConfig(state.mode);
		if (!config.stealsEnabled) {
			throw gameError("stealsUnavailable");
		}
		const view = hitsterPlayerView(state, args.participantId);
		if (view.isActive) {
			throw gameError("activePlayerCannotSteal");
		}
		if (!view.isPlaying) {
			throw gameError("notPlaying");
		}
		if (view.hasClaimed) {
			throw gameError("stealAlreadyClaimed");
		}
		if (view.myTokens < 1) {
			throw gameError("stealNeedsToken");
		}
		const timeline = requireTimeline(view);
		if (args.dropIndex < 0 || args.dropIndex > timeline.cardIds.length) {
			throw gameError("invalidDropPosition");
		}
		await ctx.db.patch(state._id, {
			tokens: state.tokens.map((entry) =>
				entry.participantId === args.participantId
					? { ...entry, tokens: entry.tokens - 1 }
					: entry,
			),
			stealClaims: [
				...state.stealClaims,
				{
					participantId: args.participantId,
					dropIndex: args.dropIndex,
					artistGuess: args.artistGuess,
					titleGuess: args.titleGuess,
					yearGuess: args.yearGuess,
					submittedAt: Date.now(),
				},
			],
			updatedAt: Date.now(),
		});
	},
});

export const reveal = mutation({
	args: seatArgs,
	handler: async (ctx, args) => {
		const { state } = await getSessionAndState(ctx, args.sessionId);
		await requireHost(ctx, args);
		if (state?.phase !== "nowPlaying" || !state.currentCardId) {
			throw gameError("nothingToReveal");
		}
		const { currentCardId } = state;
		const players = await listPlayers(ctx, args.sessionId);
		const revealed = rules(() =>
			resolveHitsterReveal(
				state,
				currentCardId,
				players.map((player) => player._id),
			),
		);
		const now = Date.now();
		const patch = { ...revealed, previewGap: undefined, updatedAt: now };
		if (revealed.phase === "finished") {
			await finishSession(ctx, state, patch, {
				now,
				winners: [revealed.winnerParticipantId],
			});
		} else {
			await ctx.db.patch(state._id, patch);
		}
	},
});

export const nextRound = mutation({
	args: seatArgs,
	handler: async (ctx, args) => {
		const { state } = await getSessionAndState(ctx, args.sessionId);
		await requireHost(ctx, args);
		if (state?.phase !== "reveal") {
			throw gameError("finishRevealFirst");
		}
		const players = await listPlayers(ctx, args.sessionId);
		const next = advanceHitsterRound(
			state,
			players.map((player) => player._id),
		);
		const now = Date.now();
		if (next.phase === "finished") {
			await finishSession(
				ctx,
				state,
				{ ...next, previewGap: undefined, updatedAt: now },
				{ now, winners: [next.winnerParticipantId] },
			);
			return;
		}
		await ctx.db.patch(state._id, {
			...next,
			previewGap: undefined,
			roundStartedAt: now,
			updatedAt: now,
		});
	},
});

/**
 * The room as one viewer sees it. A seat the caller cannot prove is theirs
 * views it as a spectator, so naming the host's id shows no song.
 */
export const getBundle = query({
	args: {
		sessionId: v.id("gameSessions"),
		participantId: v.optional(v.id("sessionParticipants")),
		guestId: v.optional(v.string()),
	},
	handler: async (ctx, args) => {
		const bundle = await loadBundle(ctx, "hitster", args.sessionId);
		if (!bundle) {
			return null;
		}
		const { session, participants, state } = bundle;
		if (!state) {
			return { session, participants, state: null, hostPlayback: null };
		}

		const { participantId: named } = args;
		const viewer =
			named &&
			(await findOwnParticipant(ctx, { ...args, participantId: named }));
		const participantId = viewer ? viewer._id : undefined;
		const revealed = state.phase === "reveal" || state.phase === "finished";
		const isHost =
			participantId !== undefined &&
			session.hostParticipantId === participantId;

		// Never ship the deck order; hide the mystery card and other players'
		// written answers until reveal.
		const { deck, previewGap: _stored, ...shared } = state;
		const preview = hitsterLivePreview(state);
		const publicState = {
			...shared,
			deckRemaining: deck.length,
			// Only the live preview, and none for a removed player's turn.
			previewGap:
				preview && !isRemovedParticipant(participants, preview.participantId)
					? {
							participantId: preview.participantId,
							turnStartedAt: preview.turnStartedAt,
							dropIndex: preview.dropIndex,
						}
					: undefined,
			currentCardId: revealed ? state.currentCardId : undefined,
			pendingGuess: state.pendingGuess
				? revealed || state.pendingGuess.participantId === participantId
					? state.pendingGuess
					: {
							participantId: state.pendingGuess.participantId,
							dropIndex: state.pendingGuess.dropIndex,
							submittedAt: state.pendingGuess.submittedAt,
						}
				: undefined,
			// Others learn that someone stole, not where, until the reveal.
			stealClaims: state.stealClaims.map((claim) =>
				revealed || claim.participantId === participantId
					? claim
					: {
							participantId: claim.participantId,
							submittedAt: claim.submittedAt,
						},
			),
		};

		const hostPlayback =
			isHost && state.currentCardId && state.phase === "nowPlaying"
				? (() => {
						const card = getHitsterCard(state.packId, state.currentCardId);
						return card
							? {
									title: card.title,
									artistNames: card.artistNames,
									spotifyUrl: getSpotifyTrackUrl(card),
									appleMusicUrl: getAppleMusicTrackUrl(card),
									// Shim: phone builds from before APP-1239 open this field.
									// Remove once the production channel has served their
									// replacement for 90 days (after 2027-04-01).
									spotifySearchUrl: getSpotifyTrackUrl(card),
									previewUrl: card.previewUrl,
								}
							: null;
					})()
				: null;

		return { session, participants, state: publicState, hostPlayback };
	},
});
