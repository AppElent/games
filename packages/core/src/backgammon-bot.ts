/**
 * The backgammon computer: picks a whole turn for the side to move. It runs on
 * the client and plays one side of a local match; nothing here reaches Convex.
 *
 * - Easy plays a random legal turn.
 * - Normal plays the turn the heuristic scores best: pips, blots, made points.
 * - Hard looks one roll ahead: for its best candidates it averages, over the
 *   21 distinct opponent rolls, the position after the opponent's best reply
 *   (by the same heuristic), and plays the candidate that does best. It stops
 *   at a time budget, so a slow phone gets a slightly weaker move, never a
 *   slow one.
 *
 * A turn uses as many dice as the position allows, and the higher die when
 * only one can be played. Every step is one the engine accepts
 * (`applyBackgammonMove`), bearing off included.
 */
import type {
	BackgammonColor,
	BackgammonMovePlan,
	BackgammonStep,
	BackgammonTurnState,
} from "./backgammon";
import type { BotStrength } from "./bot-strength";
import type { Rng } from "./random";

/**
 * A board as one array: indexes 0-23 are points 1-24 (white counts up,
 * black counts down), then each side's bar and borne-off checkers.
 */
type Board = Int8Array;
const WHITE_BAR = 24;
const BLACK_BAR = 25;
const WHITE_OFF = 26;
const BLACK_OFF = 27;
const BOARD_SIZE = 28;

type Side = 1 | -1;
const sideOf = (color: BackgammonColor): Side => (color === "white" ? 1 : -1);
const barOf = (side: Side) => (side === 1 ? WHITE_BAR : BLACK_BAR);
const offOf = (side: Side) => (side === 1 ? WHITE_OFF : BLACK_OFF);

/** Point 25 stands for the bar: a checker there has the whole board to go. */
const BAR = 25;

function toBoard(state: Pick<BackgammonTurnState, "points" | "bar" | "off">) {
	const board = new Int8Array(BOARD_SIZE);
	for (const point of state.points) {
		if (point.color && point.count > 0) {
			board[point.point - 1] =
				point.color === "white" ? point.count : -point.count;
		}
	}
	board[WHITE_BAR] = state.bar.white;
	board[BLACK_BAR] = state.bar.black;
	board[WHITE_OFF] = state.off.white;
	board[BLACK_OFF] = state.off.black;
	return board;
}

/** The side's checkers on point `rel`, counted from its own home (1) outwards (24). */
function own(board: Board, side: Side, rel: number) {
	const value = board[side === 1 ? rel - 1 : 24 - rel];
	return Math.max(0, side * value);
}

/** The absolute point a side's relative point `rel` lands on. */
const absolute = (side: Side, rel: number) => (side === 1 ? rel : 25 - rel);

function canBearOff(board: Board, side: Side) {
	if (board[barOf(side)] > 0) return false;
	for (let rel = 7; rel <= 24; rel++) {
		if (own(board, side, rel) > 0) return false;
	}
	return true;
}

/** Where a checker on relative point `from` (25: the bar) lands with `die`; 0 is off. */
function landing(board: Board, side: Side, from: number, die: number) {
	const to = from - die;
	if (to < 1) {
		return from === BAR || !canBearOff(board, side) ? -1 : 0;
	}
	// Two or more of the opponent's checkers hold the point.
	return own(board, -side as Side, 25 - to) >= 2 ? -1 : to;
}

function move(board: Board, side: Side, from: number, to: number) {
	const next = board.slice() as Board;
	if (from === BAR) next[barOf(side)] -= 1;
	else next[absolute(side, from) - 1] -= side;
	if (to === 0) {
		next[offOf(side)] += 1;
		return next;
	}
	const index = absolute(side, to) - 1;
	if (next[index] === -side) {
		// A lone opposing blot goes to the bar.
		next[index] = 0;
		next[barOf(-side as Side)] += 1;
	}
	next[index] += side;
	return next;
}

type Candidate = { board: Board; steps: RelStep[] };
type RelStep = { from: number; to: number; dieIndex: number };

/**
 * Calls `leaf` for every position the side can stop at with `dice`: where no
 * die is left or none plays. With doubles the checkers move furthest first,
 * which reaches every position while skipping most orders of the same moves.
 * `steps` is reused: copy it to keep it. A leaf that returns true ends the
 * walk there.
 */
function walkTurns(
	board: Board,
	side: Side,
	dice: readonly number[],
	leaf: (board: Board, steps: readonly RelStep[]) => boolean | undefined,
) {
	const isDouble = dice.length === 4;
	const used = dice.map(() => false);
	const steps: RelStep[] = [];
	let stopped = false;
	const visit = (current: Board, ceiling: number) => {
		let moved = false;
		const tried: number[] = [];
		for (let i = 0; i < dice.length && !stopped; i++) {
			const die = dice[i];
			if (used[i] || tried.includes(die)) continue;
			tried.push(die);
			// Checkers on the bar enter before any other moves.
			const onBar = current[barOf(side)] > 0;
			for (
				let from = onBar ? BAR : 24;
				from >= (onBar ? BAR : 1) && !stopped;
				from--
			) {
				if (isDouble && from > ceiling) continue;
				if (from !== BAR && own(current, side, from) === 0) continue;
				const to = landing(current, side, from, die);
				if (to < 0) continue;
				moved = true;
				used[i] = true;
				steps.push({ from, to, dieIndex: i });
				visit(move(current, side, from, to), from);
				steps.pop();
				used[i] = false;
			}
		}
		if (!moved && leaf(current, steps)) stopped = true;
	};
	visit(board, BAR);
}

/**
 * Keeps the turns that count: those using the most dice, and, when only one
 * of two different dice plays, those using the higher one if any can.
 */
function turnFilter(dice: readonly number[]) {
	const high =
		dice.length === 2 && dice[0] !== dice[1] ? (dice[0] > dice[1] ? 0 : 1) : -1;
	let most = 0;
	let highFound = false;
	return {
		/** Whether this leaf is kept; `reset` means every leaf kept so far is out. */
		accept(steps: readonly RelStep[]): "keep" | "reset" | "skip" {
			const usesHigh = steps.length === 1 && steps[0].dieIndex === high;
			if (
				steps.length < most ||
				(steps.length === 1 && most === 1 && highFound && !usesHigh)
			) {
				return "skip";
			}
			const longer = steps.length > most;
			const firstHigh = most === 1 && usesHigh && !highFound;
			most = steps.length;
			if (usesHigh) highFound = true;
			return longer || (firstHigh && steps.length === 1) ? "reset" : "keep";
		},
	};
}

/** Every distinct position the side can reach with `dice`, by the rules above. */
function turns(board: Board, side: Side, dice: readonly number[]) {
	const found = new Map<string, Candidate>();
	const filter = turnFilter(dice);
	walkTurns(board, side, dice, (current, steps) => {
		const verdict = filter.accept(steps);
		if (verdict === "skip") return;
		if (verdict === "reset") found.clear();
		const key = current.join();
		if (!found.has(key)) found.set(key, { board: current, steps: [...steps] });
		return false;
	});
	return [...found.values()];
}

/** How many positions the reply search scores between looks at the clock. */
const LEAVES_PER_CLOCK_CHECK = 16;

/**
 * The side's best heuristic over its legal turns with `dice`, null when it
 * cannot move, or "stopped" when `outOfTime` said to stop partway.
 */
function bestTurnValue(
	board: Board,
	side: Side,
	dice: readonly number[],
	outOfTime: () => boolean,
): number | null | "stopped" {
	const filter = turnFilter(dice);
	let best: number | null = null;
	let leaves = 0;
	let stopped = false;
	walkTurns(board, side, dice, (current, steps) => {
		if (++leaves % LEAVES_PER_CLOCK_CHECK === 0 && outOfTime()) {
			stopped = true;
			return true;
		}
		const verdict = filter.accept(steps);
		if (verdict === "skip" || steps.length === 0) return false;
		const value = evaluate(current, side);
		best = verdict === "reset" || best === null ? value : Math.max(best, value);
		return false;
	});
	return stopped ? "stopped" : best;
}

/** Chance (out of 36) that a checker this many pips away hits a blot. */
const SHOT_ODDS = [
	0, 11, 12, 14, 15, 15, 17, 6, 6, 5, 3, 2, 3, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0,
	1,
];

/** What a made point is worth, by relative point: the home board and bar point most. */
const POINT_VALUE = [
	0, 3, 4, 5, 6, 6, 5, 6, 3, 2, 1, 1, 1, 1, 1, 1, 1, 1, 2, 3, 3, 3, 2, 1, 1,
];

function pipsOf(board: Board, side: Side) {
	let pips = board[barOf(side)] * 25;
	for (let rel = 1; rel <= 24; rel++) pips += own(board, side, rel) * rel;
	return pips;
}

/**
 * One side's standing: fewer pips, made points and long primes are good,
 * blots the other side can hit are bad. `exposed` weighs those blots: full
 * when the other side rolls next.
 */
function standing(board: Board, side: Side, exposed: number, contact: boolean) {
	if (board[offOf(side)] >= 15) return 10_000;
	let score = -pipsOf(board, side);
	if (!contact) return score + board[offOf(side)] * 2;
	const other = -side as Side;
	let prime = 0;
	let homePoints = 0;
	for (let rel = 1; rel <= 24; rel++) {
		const count = own(board, side, rel);
		if (count >= 2) {
			score += POINT_VALUE[rel];
			prime += 1;
			score += prime > 1 ? prime * 1.5 : 0;
			if (rel <= 6) homePoints += 1;
			continue;
		}
		prime = 0;
		if (count !== 1) continue;
		// A blot: the other side's checkers behind it may hit it.
		// The other side moves up this side's points and enters from point 0.
		let odds = board[barOf(other)] > 0 ? SHOT_ODDS[rel] : 0;
		for (let q = Math.max(1, rel - 12); q < rel; q++) {
			if (own(board, other, 25 - q) > 0) odds += SHOT_ODDS[rel - q];
		}
		if (odds > 0) {
			score -= exposed * Math.min(1, odds / 36) * (25 - rel + 8);
		}
	}
	// A checker on the bar against a closing board loses turns.
	score += board[barOf(other)] * homePoints * 2;
	return score;
}

/** Whether any checker still has to pass an opposing one. */
function inContact(board: Board) {
	if (board[WHITE_BAR] > 0 || board[BLACK_BAR] > 0) return true;
	// White runs down the points and black up: they meet while a white
	// checker sits above a black one.
	let highestWhite = 0;
	let lowestBlack = 25;
	for (let p = 1; p <= 24; p++) {
		if (board[p - 1] > 0) highestWhite = p;
		if (board[p - 1] < 0 && lowestBlack === 25) lowestBlack = p;
	}
	return highestWhite > lowestBlack;
}

/** The heuristic, for `side`, of a position the other side moves from next. */
function evaluate(board: Board, side: Side) {
	const contact = inContact(board);
	return (
		standing(board, side, 1, contact) -
		standing(board, -side as Side, 0.25, contact)
	);
}

/** The 21 distinct rolls with their weight out of 36. */
const ROLLS: ReadonlyArray<{ dice: number[]; weight: number }> = (() => {
	const rolls: Array<{ dice: number[]; weight: number }> = [];
	for (let a = 1; a <= 6; a++) {
		for (let b = a; b <= 6; b++) {
			rolls.push(
				a === b
					? { dice: [a, a, a, a], weight: 1 }
					: { dice: [a, b], weight: 2 },
			);
		}
	}
	return rolls;
})();

/** How many of Normal's best turns Hard looks a roll ahead from. */
const HARD_CANDIDATES = 4;

/**
 * When Hard stops looking ahead, in ms from the start of its move by the
 * device's own clock. The device budget is 300 ms a move, listing and ranking
 * the turns included. The look-ahead checks the clock before each opponent
 * roll and every few positions inside a reply, so it stops within a fraction
 * of a millisecond of this; the rest of the 300 ms covers that and turning
 * the chosen turn into steps.
 */
export const HARD_LOOKAHEAD_BUDGET_MS = 250;

/** Milliseconds from any fixed start: the device's clock, or a test's. */
export type BotClock = () => number;

/**
 * The average heuristic for `side` after each opponent roll and its best
 * reply, or null when `outOfTime` says to stop before all 21 rolls are in.
 */
function lookAhead(board: Board, side: Side, outOfTime: () => boolean) {
	if (board[offOf(side)] >= 15) return 10_000;
	const other = -side as Side;
	let total = 0;
	for (const roll of ROLLS) {
		if (outOfTime()) return null;
		const reply = bestTurnValue(board, other, roll.dice, outOfTime);
		if (reply === "stopped") return null;
		// No reply at all leaves the board as it is, with this side to roll.
		const value = reply === null ? evaluate(board, side) : -reply;
		total += value * roll.weight;
	}
	return total / 36;
}

function toPlan(
	state: BackgammonTurnState,
	side: Side,
	steps: readonly RelStep[],
): BackgammonMovePlan {
	return {
		steps: steps.map(
			(step): BackgammonStep => ({
				from: step.from === BAR ? "bar" : absolute(side, step.from),
				to: step.to === 0 ? "off" : absolute(side, step.to),
				die: state.dice[step.dieIndex],
				dieIndex: step.dieIndex,
			}),
		),
	};
}

/**
 * Every distinct turn the side to move can play with its unused dice, each as
 * its steps in order. Empty when no die can be played.
 */
export function legalBackgammonTurns(
	state: BackgammonTurnState,
): BackgammonMovePlan[] {
	const side = sideOf(state.activeColor);
	const unused = state.dice.flatMap((_die, i) => (state.used[i] ? [] : [i]));
	const dice = unused.map((i) => state.dice[i]);
	return turns(toBoard(state), side, dice)
		.filter((turn) => turn.steps.length > 0)
		.map((turn) =>
			toPlan(
				state,
				side,
				turn.steps.map((step) => ({
					...step,
					dieIndex: unused[step.dieIndex],
				})),
			),
		);
}

/**
 * The turn the computer plays at `strength`, as steps in order, or null when
 * no die can be played. `random` only matters at Easy. Hard stops looking
 * ahead once `clock` has run `HARD_LOOKAHEAD_BUDGET_MS` past the start of the
 * move and plays the best turn it has scored, Normal's when it scored none,
 * so a move stays within budget however slow the device.
 */
export function chooseBackgammonTurn(
	state: BackgammonTurnState,
	strength: BotStrength,
	random: Rng,
	clock: BotClock = Date.now,
): BackgammonMovePlan | null {
	const deadline = strength === "hard" ? clock() + HARD_LOOKAHEAD_BUDGET_MS : 0;
	const side = sideOf(state.activeColor);
	const unused = state.dice.flatMap((_die, i) => (state.used[i] ? [] : [i]));
	const options = turns(
		toBoard(state),
		side,
		unused.map((i) => state.dice[i]),
	).filter((turn) => turn.steps.length > 0);
	if (options.length === 0) return null;
	let chosen: Candidate;
	if (strength === "easy") {
		chosen = options[Math.floor(random() * options.length)];
	} else {
		const ranked = options
			.map((turn) => ({ turn, score: evaluate(turn.board, side) }))
			.sort((a, b) => b.score - a.score);
		chosen = ranked[0].turn;
		if (strength === "hard" && ranked.length > 1) {
			const outOfTime = () => clock() >= deadline;
			let best = Number.NEGATIVE_INFINITY;
			for (const { turn } of ranked.slice(0, HARD_CANDIDATES)) {
				const value = lookAhead(turn.board, side, outOfTime);
				if (value === null) break;
				if (value > best) {
					best = value;
					chosen = turn;
				}
			}
		}
	}
	return toPlan(
		state,
		side,
		chosen.steps.map((step) => ({ ...step, dieIndex: unused[step.dieIndex] })),
	);
}
