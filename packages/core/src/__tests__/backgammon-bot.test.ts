import { describe, expect, it } from "vitest";
import {
	applyBackgammonMove,
	applyBackgammonPlan,
	type BackgammonColor,
	type BackgammonMovePlan,
	type BackgammonPoint,
	type BackgammonTurnState,
	createInitialBackgammonState,
	getBackgammonWinner,
	hasLegalBackgammonMove,
	planBackgammonMove,
	rollBackgammonDice,
	withBackgammonDice,
} from "../backgammon";
import {
	chooseBackgammonTurn,
	HARD_LOOKAHEAD_BUDGET_MS,
	legalBackgammonTurns,
} from "../backgammon-bot";
import { BOT_STRENGTHS, type BotStrength } from "../bot-strength";
import { mulberry32, type Rng } from "../random";

const other = (color: BackgammonColor): BackgammonColor =>
	color === "white" ? "black" : "white";

/** Plays one turn: roll, the strength's turn, hand over. */
function playTurn(
	state: BackgammonTurnState,
	strength: BotStrength,
	random: Rng,
): BackgammonTurnState {
	const rolled = withBackgammonDice(state, rollBackgammonDice(random));
	// A clock that never moves: Hard always finishes its look-ahead, so a
	// seeded game plays the same however busy the machine is.
	const plan = chooseBackgammonTurn(rolled, strength, random, () => 0);
	const moved = plan ? applyBackgammonPlan(rolled, plan) : rolled;
	return {
		...moved,
		activeColor: other(moved.activeColor),
		dice: [],
		used: [],
	};
}

/** A whole game; returns the colour that bore off first. */
function playGame(
	white: BotStrength,
	black: BotStrength,
	seed: number,
): BackgammonColor {
	const random = mulberry32(seed);
	let state = createInitialBackgammonState();
	for (let turn = 0; turn < 5_000; turn++) {
		state = playTurn(
			state,
			state.activeColor === "white" ? white : black,
			random,
		);
		const winner = getBackgammonWinner(state.off);
		if (winner) return winner;
	}
	throw new Error(`game ${seed} did not end`);
}

/** `count` positions with fresh dice, taken from seeded games of mixed strengths. */
function seededPositions(count: number) {
	const positions: BackgammonTurnState[] = [];
	for (let seed = 1; positions.length < count; seed++) {
		const random = mulberry32(seed);
		const strengths: BotStrength[] = ["easy", "normal"];
		let state = createInitialBackgammonState();
		while (
			getBackgammonWinner(state.off) === null &&
			positions.length < count
		) {
			positions.push(withBackgammonDice(state, rollBackgammonDice(random)));
			state = playTurn(state, strengths[positions.length % 2], random);
		}
	}
	return positions;
}

/**
 * Checks each step against the engine's own single-die move, with only the
 * step's die left to spend, so the engine cannot pick another die.
 */
function playThroughEngine(
	state: BackgammonTurnState,
	plan: BackgammonMovePlan,
) {
	let current = state;
	for (const step of plan.steps) {
		expect(current.used[step.dieIndex]).toBe(false);
		expect(current.dice[step.dieIndex]).toBe(step.die);
		const onlyThisDie = {
			...current,
			used: current.used.map((used, i) => used || i !== step.dieIndex),
		};
		const checked = applyBackgammonMove(onlyThisDie, {
			color: current.activeColor,
			from: step.from,
			to: step.to,
		});
		current = applyBackgammonPlan(current, { steps: [step] });
		expect(checked.state.points).toEqual(current.points);
		expect(checked.state.bar).toEqual(current.bar);
		expect(checked.state.off).toEqual(current.off);
	}
	return current;
}

/** The most dice any order of single-die engine moves can spend. */
function mostDiceByEngine(state: BackgammonTurnState): number {
	let most = 0;
	const sources: Array<number | "bar"> =
		state.bar[state.activeColor] > 0
			? ["bar"]
			: state.points
					.filter((point) => point.color === state.activeColor)
					.map((point) => point.point);
	const tried = new Set<number>();
	for (let i = 0; i < state.dice.length; i++) {
		if (state.used[i] || tried.has(state.dice[i])) continue;
		tried.add(state.dice[i]);
		const onlyThisDie = {
			...state,
			used: state.used.map((used, j) => used || j !== i),
		};
		for (const from of sources) {
			for (let to = 1; to <= 25; to++) {
				const target = to === 25 ? "off" : to;
				const plan = planBackgammonMove(onlyThisDie, from, target, false);
				if (!plan) continue;
				const next = applyBackgammonPlan(state, {
					steps: [{ ...plan.steps[0], dieIndex: i }],
				});
				most = Math.max(most, 1 + mostDiceByEngine(next));
				if (most === state.used.filter((used) => !used).length) return most;
			}
		}
	}
	return most;
}

function board(
	checkers: Array<[number, BackgammonColor, number]>,
): BackgammonPoint[] {
	const points: BackgammonPoint[] = Array.from({ length: 24 }, (_, i) => ({
		point: i + 1,
		count: 0,
	}));
	for (const [point, color, count] of checkers) {
		points[point - 1] = { point, color, count };
	}
	return points;
}

describe("backgammon computer", () => {
	it("enters from the bar before anything else", () => {
		const state: BackgammonTurnState = {
			...createInitialBackgammonState(),
			bar: { white: 1, black: 0 },
			points: createInitialBackgammonState().points.map((point) =>
				point.point === 24 ? { ...point, count: 1 } : point,
			),
			dice: [3, 5],
			used: [false, false],
		};
		for (const plan of legalBackgammonTurns(state)) {
			expect(plan.steps[0].from).toBe("bar");
		}
	});

	it("plays the higher die when only one die can be played", () => {
		// White's back checker can move 6 or 2 but not both: point 12 is held.
		const state: BackgammonTurnState = {
			points: board([
				[20, "white", 1],
				[12, "black", 2],
				[1, "black", 9],
				[3, "white", 14],
			]),
			bar: { white: 0, black: 0 },
			off: { white: 0, black: 0 },
			activeColor: "white",
			dice: [6, 2],
			used: [false, false],
		};
		const turns = legalBackgammonTurns(state);
		expect(turns.length).toBeGreaterThan(0);
		for (const plan of turns) {
			expect(plan.steps).toHaveLength(1);
			expect(plan.steps[0].die).toBe(6);
		}
	});

	it("has no turn when no die can be played", () => {
		const state: BackgammonTurnState = {
			points: board([
				[19, "black", 2],
				[20, "black", 2],
				[21, "black", 2],
				[22, "black", 2],
				[23, "black", 2],
				[24, "black", 2],
				[5, "white", 14],
			]),
			bar: { white: 1, black: 0 },
			off: { white: 0, black: 3 },
			activeColor: "white",
			dice: [4, 2],
			used: [false, false],
		};
		expect(legalBackgammonTurns(state)).toEqual([]);
		for (const strength of BOT_STRENGTHS) {
			expect(chooseBackgammonTurn(state, strength, Math.random)).toBeNull();
		}
	});

	it("bears off when it can win this turn", () => {
		const state: BackgammonTurnState = {
			points: board([
				[1, "white", 1],
				[2, "white", 1],
				[13, "black", 15],
			]),
			bar: { white: 0, black: 0 },
			off: { white: 13, black: 0 },
			activeColor: "white",
			dice: [6, 5],
			used: [false, false],
		};
		for (const strength of ["normal", "hard"] as const) {
			const plan = chooseBackgammonTurn(state, strength, Math.random);
			expect(plan?.steps.map((step) => step.to)).toEqual(["off", "off"]);
		}
	});

	it("hits a blot it can hit safely at Normal and Hard", () => {
		const opening = createInitialBackgammonState();
		const state: BackgammonTurnState = {
			...opening,
			points: opening.points.map((point) =>
				point.point === 1
					? { point: 1, color: "black", count: 1 }
					: point.point === 3
						? { point: 3, color: "black", count: 1 }
						: point,
			),
			dice: [3, 5],
			used: [false, false],
		};
		for (const strength of ["normal", "hard"] as const) {
			const plan = chooseBackgammonTurn(state, strength, Math.random);
			const after = plan && applyBackgammonPlan(state, plan);
			expect(after?.bar.black).toBeGreaterThan(0);
		}
	});

	it("plays only legal turns over 10,000 seeded positions, at every strength", () => {
		const positions = seededPositions(10_000);
		const random = mulberry32(7);
		positions.forEach((state, index) => {
			for (const strength of BOT_STRENGTHS) {
				const plan = chooseBackgammonTurn(state, strength, random);
				if (!plan) {
					expect(hasLegalBackgammonMove(state)).toBe(false);
					continue;
				}
				const after = playThroughEngine(state, plan);
				// Nothing is left that the turn could still have played.
				if (getBackgammonWinner(after.off) === null) {
					expect(hasLegalBackgammonMove(after)).toBe(false);
				}
				// As many dice as any order of moves can use (checked on a sample).
				if (strength === "easy" && index % 10 === 0) {
					expect(plan.steps).toHaveLength(mostDiceByEngine(state));
				}
			}
		});
	}, 120_000);

	it("wins at Hard at least 75% and at Normal at least 60% of 500 seeded games against Easy", () => {
		const games = 500;
		const winsAgainstEasy = (strength: BotStrength) => {
			let wins = 0;
			for (let game = 0; game < games; game++) {
				// Swap colours every game so neither side always opens.
				const asWhite = game % 2 === 0;
				const winner = asWhite
					? playGame(strength, "easy", game + 1)
					: playGame("easy", strength, game + 1);
				if ((winner === "white") === asWhite) wins++;
			}
			return wins / games;
		};
		expect(winsAgainstEasy("hard")).toBeGreaterThanOrEqual(0.75);
		expect(winsAgainstEasy("normal")).toBeGreaterThanOrEqual(0.6);
	}, 180_000);

	/**
	 * The device budget is 300 ms a Hard move on an iPhone 12-class phone.
	 * The bound itself is kept on the device: Hard stops looking ahead at
	 * `HARD_LOOKAHEAD_BUDGET_MS` by the phone's own clock (tested below), so
	 * no speed ratio between machines is needed for it to hold.
	 *
	 * This benchmark checks that Hard normally finishes its full look-ahead
	 * well inside that bound, rather than being cut short. Hermes interprets
	 * bytecode without a JIT and runs this kind of tight array code about 10x
	 * slower than Node's V8 on a CI machine, so the test holds a move to
	 * 300 / 10 = 30 ms here. That 10x is an estimate, not a measurement on a
	 * phone. It times the slowest moves: doubles in the middle game, where
	 * both sides have the most turns.
	 */
	it("decides a Hard move within the scaled 300 ms budget", () => {
		const DEVICE_BUDGET_MS = 300;
		const HERMES_SLOWDOWN = 10;
		const budget = DEVICE_BUDGET_MS / HERMES_SLOWDOWN;
		const doubles = seededPositions(400)
			.slice(20)
			.filter((state) => state.dice.length === 4)
			.slice(0, 40);
		// Warm up the JIT as a long-running app would be.
		for (const state of doubles.slice(0, 5)) {
			chooseBackgammonTurn(state, "hard", Math.random);
		}
		const times = doubles.map((state) => {
			const start = Date.now();
			chooseBackgammonTurn(state, "hard", Math.random);
			return Date.now() - start;
		});
		times.sort((a, b) => a - b);
		const p90 = times[Math.floor(times.length * 0.9)];
		expect(p90).toBeLessThan(budget);
	});

	it("stops looking ahead at its time budget and plays Normal's turn when it has scored none", () => {
		const doubles = seededPositions(400)
			.slice(20)
			.filter((state) => state.dice.length === 4)
			.slice(0, 10);
		for (const state of doubles) {
			// A phone so slow the budget is spent before the first opponent roll.
			let reads = 0;
			const slowClock = () => (reads++ === 0 ? 0 : HARD_LOOKAHEAD_BUDGET_MS);
			const plan = chooseBackgammonTurn(state, "hard", Math.random, slowClock);
			// One read sets the deadline and one finds it passed: no roll is searched.
			expect(reads).toBe(2);
			expect(plan).toEqual(chooseBackgammonTurn(state, "normal", Math.random));
		}
	});

	it("checks its clock before every opponent roll it searches", () => {
		const [state] = seededPositions(400)
			.slice(20)
			.filter((position) => position.dice.length === 4);
		let reads = 0;
		chooseBackgammonTurn(state, "hard", Math.random, () => {
			reads++;
			return 0;
		});
		// The deadline, then one check per roll for each of up to 4 candidates.
		expect(reads).toBeGreaterThan(21);
		expect(reads).toBeLessThanOrEqual(1 + 4 * 21);
	});
});
