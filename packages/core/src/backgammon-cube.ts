/**
 * The optional doubling cube for a single game of backgammon, shared by local
 * play, the computer and Convex. The rules are in
 * `designs/backgammon/doubling-cube_final.md`.
 *
 * Offering a double raises the stake and has nothing to do with rolling
 * doubles: matching dice only give four moves.
 */
import {
	BACKGAMMON_COLORS,
	type BackgammonColor,
	type BackgammonTurnState,
	getBackgammonWinner,
} from "./backgammon";
import { opponent } from "./duel";
import { GameRuleError } from "./errors";

/** The cube's highest value: a 64 can no longer be turned. */
export const MAX_CUBE_VALUE = 64;

/**
 * A game played with the cube. Without `owner` the cube sits in the middle and
 * either player may turn it. `offeredBy` is a double waiting for an answer;
 * `passedBy` ended the game by declining one.
 */
export type BackgammonCube = {
	value: number;
	owner?: BackgammonColor;
	offeredBy?: BackgammonColor;
	passedBy?: BackgammonColor;
	/**
	 * Online only: when the waiting double was offered. An answer names it, so
	 * an answer sent for an earlier offer cannot settle a later one.
	 */
	offeredAt?: number;
};

export const BACKGAMMON_RESULT_REASONS = [
	"single",
	"gammon",
	"backgammon",
	"pass",
] as const;
export type BackgammonResultReason = (typeof BACKGAMMON_RESULT_REASONS)[number];

/** How a finished game ended: who won, why, and the points it was worth. */
export type BackgammonOutcome = {
	winner: BackgammonColor;
	reason: BackgammonResultReason;
	/** The cube value times one (single), two (gammon) or three (backgammon). */
	points: number;
};

const MULTIPLIER: Record<Exclude<BackgammonResultReason, "pass">, number> = {
	single: 1,
	gammon: 2,
	backgammon: 3,
};

export function newBackgammonCube(): BackgammonCube {
	return { value: 1 };
}

const other = (color: BackgammonColor) => opponent(BACKGAMMON_COLORS, color);

/** Who must act now: the player answering a double, or else the player to move. */
export function backgammonActor(
	state: Pick<BackgammonTurnState, "activeColor">,
	cube: BackgammonCube | undefined,
): BackgammonColor {
	return cube?.offeredBy ? other(cube.offeredBy) : state.activeColor;
}

/** A double is waiting for its answer, so nobody may roll or move. */
export function isDoublePending(cube: BackgammonCube | undefined) {
	return Boolean(cube?.offeredBy);
}

/**
 * Why `color` may not offer a double now, or null when they may. Only the
 * player to move, before rolling, once the game has opened, while they hold
 * the cube or it sits in the middle, and below 64.
 */
export function doubleBlock(
	state: Pick<BackgammonTurnState, "activeColor" | "dice" | "off">,
	cube: BackgammonCube | undefined,
	color: BackgammonColor,
	opened: boolean,
) {
	if (!cube) return "cubeOff" as const;
	if (cube.passedBy || getBackgammonWinner(state.off))
		return "gameAlreadyFinished" as const;
	if (cube.offeredBy) return "doublePending" as const;
	if (state.activeColor !== color) return "notYourTurn" as const;
	if (!opened) return "doubleAfterOpening" as const;
	if (state.dice.length > 0) return "doubleBeforeRolling" as const;
	if (cube.owner && cube.owner !== color) return "cubeNotYours" as const;
	if (cube.value >= MAX_CUBE_VALUE) return "cubeAtMaximum" as const;
	return null;
}

export function canOfferDouble(
	state: Pick<BackgammonTurnState, "activeColor" | "dice" | "off">,
	cube: BackgammonCube | undefined,
	color: BackgammonColor,
	opened: boolean,
) {
	return doubleBlock(state, cube, color, opened) === null;
}

/** `color` offers to double; throws when they may not. */
export function offerDouble(
	state: Pick<BackgammonTurnState, "activeColor" | "dice" | "off">,
	cube: BackgammonCube | undefined,
	color: BackgammonColor,
	opened: boolean,
): BackgammonCube {
	const block = doubleBlock(state, cube, color, opened);
	if (block || !cube) throw new GameRuleError(block ?? "cubeOff");
	return { ...cube, offeredBy: color };
}

/**
 * `color` answers the waiting double. A take doubles the stake and hands them
 * the cube; a pass ends the game at the stake before the offer.
 */
export function answerDouble(
	cube: BackgammonCube | undefined,
	color: BackgammonColor,
	take: boolean,
): BackgammonCube {
	if (!cube?.offeredBy || cube.passedBy) throw new GameRuleError("noDouble");
	if (cube.offeredBy === color) throw new GameRuleError("ownOffer");
	if (!take) return { value: cube.value, owner: cube.owner, passedBy: color };
	return { value: cube.value * 2, owner: color };
}

/**
 * The finished game's result, or null while it goes on. Without a cube the
 * result is still worked out, but the screens show only the winner, as before
 * the cube existed.
 */
export function backgammonOutcome(
	state: Pick<BackgammonTurnState, "points" | "bar" | "off">,
	cube: BackgammonCube | undefined,
): BackgammonOutcome | null {
	if (cube?.passedBy) {
		return {
			winner: other(cube.passedBy),
			reason: "pass",
			points: cube.value,
		};
	}
	const winner = getBackgammonWinner(state.off);
	if (!winner) return null;
	const reason = finishReason(state, winner);
	return { winner, reason, points: (cube?.value ?? 1) * MULTIPLIER[reason] };
}

function finishReason(
	state: Pick<BackgammonTurnState, "points" | "bar" | "off">,
	winner: BackgammonColor,
): Exclude<BackgammonResultReason, "pass"> {
	const loser = other(winner);
	if (state.off[loser] > 0) return "single";
	if (state.bar[loser] > 0) return "backgammon";
	// The winner's home board: White's is 1-6, Black's 19-24.
	const [lo, hi] = winner === "white" ? [1, 6] : [19, 24];
	const stuck = state.points.some(
		(point) =>
			point.point >= lo &&
			point.point <= hi &&
			point.color === loser &&
			point.count > 0,
	);
	return stuck ? "backgammon" : "gammon";
}

/** Pips `color` still has to travel; a checker on the bar counts 25. */
export function backgammonPipCount(
	state: Pick<BackgammonTurnState, "points" | "bar">,
	color: BackgammonColor,
) {
	let pips = state.bar[color] * 25;
	for (const point of state.points) {
		if (point.color !== color) continue;
		pips += point.count * (color === "white" ? point.point : 25 - point.point);
	}
	return pips;
}

/** How far `color` leads the race, as a share of their own pip count. */
function raceLead(
	state: Pick<BackgammonTurnState, "points" | "bar">,
	color: BackgammonColor,
) {
	const own = backgammonPipCount(state, color);
	const theirs = backgammonPipCount(state, other(color));
	return (theirs - own) / Math.max(own, 1);
}

/**
 * Whether the computer offers a double: a race lead of 8% or more (9% to
 * redouble a cube it owns), the common pip-count rule of thumb.
 */
export function computerWantsToDouble(
	state: Pick<BackgammonTurnState, "points" | "bar">,
	cube: BackgammonCube,
	color: BackgammonColor,
) {
	return raceLead(state, color) >= (cube.owner === color ? 0.09 : 0.08);
}

/** Whether the computer takes a double: unless it trails the race by more than 12%. */
export function computerTakes(
	state: Pick<BackgammonTurnState, "points" | "bar">,
	color: BackgammonColor,
) {
	return raceLead(state, color) >= -0.12;
}

/**
 * Wraps a backgammon seat mutation so every call says this client plays the
 * cube. The server will refuse a cube game's seat calls without it: an
 * installed phone that predates the cube could never answer a double.
 */
export function withCubeClient<Args extends object, Result>(
	mutation: (args: Args & { supportsDoublingCube: true }) => Promise<Result>,
) {
	return (args: Args) => mutation({ ...args, supportsDoublingCube: true });
}
