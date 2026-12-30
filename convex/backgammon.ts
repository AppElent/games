import {
	applyBackgammonMove,
	BACKGAMMON_COLORS,
	canEndBackgammonTurn,
	createInitialBackgammonState,
	getBackgammonWinner,
	rollBackgammonDice,
	toTurnState,
} from "@arcadeclub/core/backgammon";
import {
	answerDouble as answerCube,
	type BackgammonCube,
	newBackgammonCube,
	offerDouble as offerCube,
} from "@arcadeclub/core/backgammon-cube";
import { opponent } from "@arcadeclub/core/duel";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import {
	BACKGAMMON_DUEL,
	finishDuel,
	rematchDuel,
	requireSeat,
	requireTurn,
	seatHost,
} from "./lib/duel";
import { gameError, rules } from "./lib/errors";
import {
	findGameState,
	loadBundle,
	loadGame,
	loadSession,
	requireHost,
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
import { scheduleTurnCheck } from "./lib/push";

/**
 * A backgammon seat call: the client says it plays the doubling cube. Installed
 * phones that predate the cube leave the flag out.
 */
const cubeSeatArgs = {
	...seatArgs,
	supportsDoublingCube: v.optional(v.boolean()),
};

/**
 * Refuses a cube game's seat call from a client that predates the cube. Such a
 * phone has no Take or Pass, so it could never answer a double, even from a
 * seat it reached by remembering a watcher id that later became a player.
 */
function requireCubeClient(
	state: Doc<"backgammonGameStates">,
	args: { supportsDoublingCube?: boolean },
) {
	if (state.cube && !args.supportsDoublingCube) {
		throw gameError("updateToPlayCube");
	}
}

/** Rolling and moving wait while a double is waiting for its answer. */
function requireNoPendingDouble(state: Doc<"backgammonGameStates">) {
	if (state.cube?.offeredBy) {
		throw gameError("answerDoubleFirst");
	}
}

async function insertState(
	ctx: MutationCtx,
	sessionId: Id<"gameSessions">,
	hostParticipantId: Id<"sessionParticipants">,
	doublingCube = false,
) {
	const now = Date.now();
	const initialState = createInitialBackgammonState();
	const hostSeat = await seatHost(ctx, BACKGAMMON_DUEL, hostParticipantId);
	return await ctx.db.insert("backgammonGameStates", {
		sessionId,
		phase: "waiting",
		...hostSeat,
		activeColor: initialState.activeColor,
		points: initialState.points,
		bar: initialState.bar,
		off: initialState.off,
		dice: initialState.dice,
		usedDice: [],
		...(doublingCube ? { cube: newBackgammonCube() } : {}),
		createdAt: now,
		updatedAt: now,
	});
}

export const create = mutation({
	args: {
		...hostedSessionArgs,
		// Optional, so installed builds that predate the cube still create games without it.
		doublingCube: v.optional(v.boolean()),
	},
	returns: createdSessionValidator,
	handler: async (ctx, { doublingCube, ...args }) => {
		const hosted = await hostGame(ctx, "backgammon", args);
		await insertState(
			ctx,
			hosted.session._id,
			hosted.participantId,
			doublingCube,
		);
		return createdSession(hosted);
	},
});

// Installed mobile builds call this: remove once no installed build predates backgammon.create.
export const createState = mutation({
	args: {
		sessionId: v.id("gameSessions"),
		hostParticipantId: v.id("sessionParticipants"),
	},
	handler: async (ctx, args) => {
		await loadSession(ctx, "backgammon", args.sessionId, "sessionNotFound");
		await requireHost(ctx, {
			sessionId: args.sessionId,
			participantId: args.hostParticipantId,
		});
		const existing = await findGameState(ctx, "backgammon", args.sessionId);
		if (existing) {
			return existing._id;
		}
		return await insertState(ctx, args.sessionId, args.hostParticipantId);
	},
});

export const rollDice = mutation({
	args: cubeSeatArgs,
	handler: async (ctx, args) => {
		const { session, state } = await loadGame(
			ctx,
			"backgammon",
			args.sessionId,
		);
		requireCubeClient(state, args);
		await requireOwnParticipant(ctx, args);
		const color = requireTurn(BACKGAMMON_DUEL, state, args.participantId);
		requireNoPendingDouble(state);
		if (state.dice.length > 0) {
			throw gameError("endTurnBeforeRolling");
		}
		const now = Date.now();
		const dice = rollBackgammonDice();
		await ctx.db.patch(state._id, {
			phase: "active",
			dice,
			usedDice: [],
			updatedAt: now,
		});
		await startSession(ctx, session, now);
		await ctx.db.insert("backgammonMoves", {
			sessionId: args.sessionId,
			participantId: args.participantId,
			moveType: "roll",
			color,
			dice,
			createdAt: now,
		});
		await scheduleTurnCheck(ctx, args.sessionId);
		return dice;
	},
});

export const applyMove = mutation({
	args: {
		...cubeSeatArgs,
		from: v.union(v.number(), v.literal("bar")),
		to: v.union(v.number(), v.literal("off")),
	},
	handler: async (ctx, args) => {
		const { state } = await loadGame(ctx, "backgammon", args.sessionId);
		requireCubeClient(state, args);
		await requireOwnParticipant(ctx, args);
		const color = requireTurn(BACKGAMMON_DUEL, state, args.participantId);
		requireNoPendingDouble(state);
		const now = Date.now();
		const result = rules(() =>
			applyBackgammonMove(toTurnState(state), {
				color,
				from: args.from,
				to: args.to,
			}),
		);

		const winner = getBackgammonWinner(result.state.off);
		const played = {
			points: result.state.points,
			bar: result.state.bar,
			off: result.state.off,
			usedDice: [...state.usedDice, result.usedDie],
			updatedAt: now,
		};
		if (winner) {
			await finishDuel(ctx, state, color, played, now);
		} else {
			await ctx.db.patch(state._id, played);
		}
		await ctx.db.insert("backgammonMoves", {
			sessionId: args.sessionId,
			participantId: args.participantId,
			moveType: "move",
			color,
			from: args.from,
			to: args.to,
			dice: [result.usedDie],
			createdAt: now,
		});
		await scheduleTurnCheck(ctx, args.sessionId);
	},
});

export const endTurn = mutation({
	args: cubeSeatArgs,
	handler: async (ctx, args) => {
		const { state } = await loadGame(ctx, "backgammon", args.sessionId);
		requireCubeClient(state, args);
		await requireOwnParticipant(ctx, args);
		const color = requireTurn(BACKGAMMON_DUEL, state, args.participantId);
		requireNoPendingDouble(state);
		if (state.dice.length === 0) {
			throw gameError("rollBeforeEndingTurn");
		}
		if (!canEndBackgammonTurn(toTurnState(state))) {
			throw gameError("movesRemaining");
		}
		const now = Date.now();
		await ctx.db.patch(state._id, {
			activeColor: opponent(BACKGAMMON_COLORS, state.activeColor),
			dice: [],
			usedDice: [],
			updatedAt: now,
		});
		await ctx.db.insert("backgammonMoves", {
			sessionId: args.sessionId,
			participantId: args.participantId,
			moveType: "endTurn",
			color,
			dice: [],
			createdAt: now,
		});
		await scheduleTurnCheck(ctx, args.sessionId);
	},
});

/**
 * The player to move offers to double before rolling. The game opens with the
 * first roll (`phase: "active"`), so the opening roll is never doubled.
 */
export const offerDouble = mutation({
	args: cubeSeatArgs,
	returns: v.null(),
	handler: async (ctx, args) => {
		const { state } = await loadGame(ctx, "backgammon", args.sessionId);
		requireCubeClient(state, args);
		await requireOwnParticipant(ctx, args);
		const color = requireTurn(BACKGAMMON_DUEL, state, args.participantId);
		const cube = rules(() =>
			offerCube(
				toTurnState(state),
				state.cube,
				color,
				state.phase === "active",
			),
		);
		const now = Date.now();
		await ctx.db.patch(state._id, {
			cube: { ...cube, offeredAt: now },
			updatedAt: now,
		});
		await ctx.db.insert("backgammonMoves", {
			sessionId: args.sessionId,
			participantId: args.participantId,
			moveType: "double",
			color,
			dice: [],
			cubeValue: cube.value * 2,
			createdAt: now,
		});
		await scheduleTurnCheck(ctx, args.sessionId);
		return null;
	},
});

/**
 * The other player takes or passes the waiting double. A pass ends the game:
 * the second answer finds it finished and is refused, so it ends once. The
 * answer names the offer (`offeredAt`), so one sent for an earlier offer, say
 * from a phone that was offline, is refused rather than settling a later one.
 */
export const answerDouble = mutation({
	args: { ...cubeSeatArgs, take: v.boolean(), offeredAt: v.number() },
	returns: v.null(),
	handler: async (ctx, args) => {
		const { state } = await loadGame(ctx, "backgammon", args.sessionId);
		requireCubeClient(state, args);
		await requireOwnParticipant(ctx, args);
		if (state.phase === "finished") {
			throw gameError("gameAlreadyFinished");
		}
		const color = requireSeat(BACKGAMMON_DUEL, state, args.participantId);
		if (state.cube?.offeredBy && state.cube.offeredAt !== args.offeredAt) {
			throw gameError("doubleAlreadyAnswered");
		}
		const cube: BackgammonCube = rules(() =>
			answerCube(state.cube, color, args.take),
		);
		const now = Date.now();
		if (cube.passedBy) {
			await finishDuel(
				ctx,
				state,
				opponent(BACKGAMMON_COLORS, color),
				{ cube },
				now,
			);
		} else {
			await ctx.db.patch(state._id, { cube, updatedAt: now });
		}
		await ctx.db.insert("backgammonMoves", {
			sessionId: args.sessionId,
			participantId: args.participantId,
			moveType: args.take ? "take" : "pass",
			color,
			dice: [],
			createdAt: now,
		});
		await scheduleTurnCheck(ctx, args.sessionId);
		return null;
	},
});

export const rematch = mutation({
	args: cubeSeatArgs,
	handler: async (ctx, args) => {
		const { state } = await loadGame(ctx, "backgammon", args.sessionId);
		requireCubeClient(state, args);
		await requireOwnParticipant(ctx, args);
		await rematchDuel(ctx, BACKGAMMON_DUEL, state, args.participantId, () => {
			const initialState = createInitialBackgammonState();
			return {
				phase: "ready",
				activeColor: initialState.activeColor,
				points: initialState.points,
				bar: initialState.bar,
				off: initialState.off,
				dice: initialState.dice,
				usedDice: [],
				// A rematch keeps the cube choice, with a fresh cube.
				cube: state.cube ? newBackgammonCube() : undefined,
			};
		});
		await scheduleTurnCheck(ctx, args.sessionId);
	},
});

export const getBundle = query({
	args: { sessionId: v.id("gameSessions") },
	handler: async (ctx, args) => {
		const bundle = await loadBundle(ctx, "backgammon", args.sessionId);
		if (!bundle) {
			return null;
		}
		const moves = await ctx.db
			.query("backgammonMoves")
			.withIndex("by_session", (q) => q.eq("sessionId", args.sessionId))
			.collect();
		return { ...bundle, moves };
	},
});
