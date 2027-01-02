import { describe, expect, it, vi } from "vitest";
import {
	type BackgammonPoint,
	type BackgammonTurnState,
	createInitialBackgammonState,
	planBackgammonMove,
} from "../backgammon";
import {
	answerDouble,
	type BackgammonCube,
	backgammonOutcome,
	backgammonPipCount,
	canOfferDouble,
	computerTakes,
	computerWantsToDouble,
	doubleBlock,
	offerDouble,
	withCubeClient,
} from "../backgammon-cube";
import {
	canDoubleLocal,
	canRollLocal,
	canToggleCube,
	computerAction,
	DEFAULT_BACKGAMMON_OPTIONS,
	isComputerTurn,
	type LocalMatch,
	type LocalMatchAction,
	localMatchOutcome,
	newLocalMatch,
	parseLocalMatch,
	reduceLocalMatch,
} from "../backgammon-local";
import { mulberry32 } from "../random";

const CUBE_ON = { ...DEFAULT_BACKGAMMON_OPTIONS, doublingCube: true };

function board(
	checkers: Array<[number, "white" | "black", number]>,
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

function finished(
	checkers: Array<[number, "white" | "black", number]>,
	off: { white: number; black: number },
	bar = { white: 0, black: 0 },
): BackgammonTurnState {
	return {
		points: board(checkers),
		bar,
		off,
		activeColor: "white",
		dice: [],
		used: [],
	};
}

describe("doubling cube rules", () => {
	const turn = {
		...createInitialBackgammonState(),
		activeColor: "black" as const,
	};

	it("lets the player to move double before rolling once the game has opened", () => {
		expect(canOfferDouble(turn, { value: 1 }, "black", true)).toBe(true);
		expect(doubleBlock(turn, undefined, "black", true)).toBe("cubeOff");
		expect(doubleBlock(turn, { value: 1 }, "black", false)).toBe(
			"doubleAfterOpening",
		);
		expect(doubleBlock(turn, { value: 1 }, "white", true)).toBe("notYourTurn");
		expect(
			doubleBlock({ ...turn, dice: [6, 6, 6, 6] }, { value: 1 }, "black", true),
		).toBe("doubleBeforeRolling");
		expect(doubleBlock(turn, { value: 2, owner: "white" }, "black", true)).toBe(
			"cubeNotYours",
		);
		expect(
			doubleBlock(turn, { value: 64, owner: "black" }, "black", true),
		).toBe("cubeAtMaximum");
		expect(
			doubleBlock(turn, { value: 1, offeredBy: "black" }, "black", true),
		).toBe("doublePending");
	});

	it("doubles the stake and hands over the cube on a take", () => {
		const offered = offerDouble(
			turn,
			{ value: 2, owner: "black" },
			"black",
			true,
		);
		expect(offered).toEqual({ value: 2, owner: "black", offeredBy: "black" });
		expect(answerDouble(offered, "white", true)).toEqual({
			value: 4,
			owner: "white",
		});
		expect(() => answerDouble(offered, "black", true)).toThrow("ownOffer");
		expect(() => answerDouble({ value: 1 }, "white", true)).toThrow("noDouble");
	});

	it("ends at the stake before the offer on a pass", () => {
		const passed = answerDouble(
			{ value: 4, owner: "black", offeredBy: "black" },
			"white",
			false,
		);
		expect(passed).toEqual({ value: 4, owner: "black", passedBy: "white" });
		expect(backgammonOutcome(createInitialBackgammonState(), passed)).toEqual({
			winner: "black",
			reason: "pass",
			points: 4,
		});
	});

	it("scores a single, gammon or backgammon times the cube", () => {
		const cube: BackgammonCube = { value: 2, owner: "black" };
		expect(
			backgammonOutcome(
				finished([[20, "black", 12]], { white: 15, black: 3 }),
				cube,
			),
		).toEqual({ winner: "white", reason: "single", points: 2 });
		expect(
			backgammonOutcome(
				finished([[12, "black", 15]], { white: 15, black: 0 }),
				cube,
			),
		).toEqual({ winner: "white", reason: "gammon", points: 4 });
		expect(
			backgammonOutcome(
				finished(
					[
						[12, "black", 14],
						[3, "black", 1],
					],
					{ white: 15, black: 0 },
				),
				cube,
			),
		).toEqual({ winner: "white", reason: "backgammon", points: 6 });
		expect(
			backgammonOutcome(
				finished(
					[[12, "black", 14]],
					{ white: 15, black: 0 },
					{ white: 0, black: 1 },
				),
				cube,
			),
		).toEqual({ winner: "white", reason: "backgammon", points: 6 });
		expect(
			backgammonOutcome(
				finished([[3, "white", 14]], { white: 0, black: 15 }),
				undefined,
			),
		).toEqual({ winner: "black", reason: "gammon", points: 2 });
		expect(backgammonOutcome(createInitialBackgammonState(), cube)).toBeNull();
	});

	it("counts pips, and the computer doubles a clear race lead and passes a lost one", () => {
		const opening = createInitialBackgammonState();
		expect(backgammonPipCount(opening, "white")).toBe(167);
		expect(backgammonPipCount(opening, "black")).toBe(167);
		const ahead = {
			points: board([
				[2, "white", 15],
				[10, "black", 15],
			]),
			bar: { white: 0, black: 0 },
		};
		expect(computerWantsToDouble(ahead, { value: 1 }, "white")).toBe(true);
		expect(computerWantsToDouble(opening, { value: 1 }, "white")).toBe(false);
		expect(computerTakes(ahead, "black")).toBe(false);
		expect(computerTakes(opening, "black")).toBe(true);
	});
});

function opened(options = CUBE_ON): LocalMatch {
	// White opens 3-1 (8/5 6/5), handing Black the turn.
	let match = newLocalMatch(0, options);
	match = reduceLocalMatch(match, { type: "roll", dice: [3, 1] }, 1);
	for (const [from, to] of [
		[8, 5],
		[6, 5],
	]) {
		const plan = planBackgammonMove(match.state, from, to, false);
		if (!plan) throw new Error("no plan");
		match = reduceLocalMatch(match, { type: "move", plan, dice: [4, 2] }, 2);
	}
	return match;
}

describe("local match with the cube", () => {
	it("keeps the cube off by default and in saves from before it", () => {
		const match = newLocalMatch(0);
		expect(match.cube).toBeUndefined();
		const { options: _options, ...old } = match;
		const parsed = parseLocalMatch(
			JSON.stringify({ ...old, options: { showNumbers: true } }),
		);
		expect(parsed?.cube).toBeUndefined();
		expect(parsed?.options.doublingCube).toBe(false);
		expect(
			reduceLocalMatch(
				opened(DEFAULT_BACKGAMMON_OPTIONS),
				{ type: "double" },
				3,
			).cube,
		).toBeUndefined();
	});

	it("refuses a double before the opening roll is played", () => {
		const match = newLocalMatch(0, CUBE_ON);
		expect(match.cube).toEqual({ value: 1 });
		expect(canDoubleLocal(match)).toBe(false);
		expect(reduceLocalMatch(match, { type: "double" }, 1)).toBe(match);
	});

	it("pauses for take or pass, then lets the doubler roll", () => {
		let match = opened();
		expect(match.state.activeColor).toBe("black");
		match = reduceLocalMatch(match, { type: "double" }, 3);
		expect(match.cube).toEqual({ value: 1, offeredBy: "black" });
		expect(match.history).toEqual([]);
		expect(canRollLocal(match)).toBe(false);
		expect(reduceLocalMatch(match, { type: "roll", dice: [2, 1] }, 4)).toBe(
			match,
		);
		match = reduceLocalMatch(match, { type: "take", dice: [2, 1] }, 4);
		expect(match.cube).toEqual({ value: 2, owner: "white" });
		expect(match.state.dice).toEqual([]);
		expect(canRollLocal(match)).toBe(true);
		expect(canDoubleLocal(match)).toBe(false);
	});

	it("ends the game on a pass with the same result for both players", () => {
		let match = reduceLocalMatch(opened(), { type: "double" }, 3);
		match = reduceLocalMatch(match, { type: "pass" }, 4);
		expect(localMatchOutcome(match)).toEqual({
			winner: "black",
			reason: "pass",
			points: 1,
		});
		expect(reduceLocalMatch(match, { type: "roll", dice: [2, 1] }, 5)).toBe(
			match,
		);
		expect(reduceLocalMatch(match, { type: "pass" }, 5)).toBe(match);
	});

	it("waits with auto-roll while the player may double, and rolls once they cannot", () => {
		let match = opened({ ...CUBE_ON, autoRoll: true });
		// White's opening was rolled by hand; Black could double, so no auto-roll.
		expect(match.state.dice).toEqual([]);
		expect(canRollLocal(match)).toBe(true);
		match = reduceLocalMatch(match, { type: "double" }, 3);
		match = reduceLocalMatch(match, { type: "take", dice: [5, 2] }, 4);
		expect(match.state.dice).toEqual([5, 2]);
	});

	it("rolls for the waiting player when the cube is switched off under auto-roll", () => {
		const waiting = opened({ ...CUBE_ON, autoRoll: true });
		expect(waiting.state.dice).toEqual([]);
		const off = reduceLocalMatch(
			waiting,
			{ type: "setOption", key: "doublingCube", value: false, dice: [6, 4] },
			3,
		);
		expect(off.cube).toBeUndefined();
		expect(off.state.dice).toEqual([6, 4]);
		const reopened = parseLocalMatch(JSON.stringify(off));
		expect(reopened?.state.dice).toEqual([6, 4]);
		expect(reopened?.options.doublingCube).toBe(false);
	});

	it("leaves a roll to press after undo, switching the cube off, then redo", () => {
		let match = opened({ ...CUBE_ON, autoRoll: true });
		match = reduceLocalMatch(match, { type: "undo" }, 3);
		match = reduceLocalMatch(
			match,
			{ type: "setOption", key: "doublingCube", value: false, dice: [6, 4] },
			4,
		);
		match = reduceLocalMatch(match, { type: "redo" }, 5);
		expect(match.cube).toBeUndefined();
		expect(match.state.activeColor).toBe("black");
		expect(match.state.dice).toEqual([]);
		expect(canRollLocal(match)).toBe(true);
		const reopened = parseLocalMatch(JSON.stringify(match));
		expect(reopened && canRollLocal(reopened)).toBe(true);
	});

	it("locks the cube switch once the cube is in play", () => {
		let match = opened();
		expect(canToggleCube(match)).toBe(true);
		match = reduceLocalMatch(match, { type: "double" }, 3);
		expect(canToggleCube(match)).toBe(false);
		const off: LocalMatchAction = {
			type: "setOption",
			key: "doublingCube",
			value: false,
			dice: [1, 2],
		};
		expect(reduceLocalMatch(match, off, 4)).toBe(match);
		const fresh = reduceLocalMatch(opened(), off, 4);
		expect(fresh.cube).toBeUndefined();
		expect(fresh.options.doublingCube).toBe(false);
	});

	it("lets the computer answer the player's double and offer its own", () => {
		const computer = { color: "black" as const, strength: "hard" as const };
		let match: LocalMatch = {
			...newLocalMatch(0, CUBE_ON, computer),
			state: {
				...createInitialBackgammonState(),
				points: board([
					[2, "white", 15],
					[10, "black", 15],
				]),
				activeColor: "white",
			},
		};
		match = reduceLocalMatch(match, { type: "double" }, 1);
		expect(isComputerTurn(match)).toBe(true);
		const answer = computerAction(match, [], mulberry32(1));
		expect(answer?.action).toEqual({ type: "pass" });

		let behind: LocalMatch = {
			...newLocalMatch(0, CUBE_ON, computer),
			state: {
				...createInitialBackgammonState(),
				points: board([
					[10, "white", 15],
					[23, "black", 15],
				]),
				activeColor: "black",
			},
		};
		expect(computerAction(behind, [], mulberry32(1))?.action).toEqual({
			type: "double",
		});
		behind = reduceLocalMatch(behind, { type: "double" }, 1);
		expect(isComputerTurn(behind)).toBe(false);
	});
});

describe("withCubeClient", () => {
	it("sends every seat call with the cube flag and returns its result", async () => {
		const mutation = vi.fn(async (args: object) => args);
		const seat = { sessionId: "s", participantId: "p" };
		await expect(withCubeClient(mutation)(seat)).resolves.toEqual({
			...seat,
			supportsDoublingCube: true,
		});
		expect(mutation).toHaveBeenCalledTimes(1);
	});
});
