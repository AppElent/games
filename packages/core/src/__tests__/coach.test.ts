import { describe, expect, it } from "vitest";
import {
	type BackgammonTurnState,
	createInitialBackgammonState,
	withBackgammonDice,
} from "../backgammon";
import { CARD_ENGINE, type CardGameState } from "../cards/engine";
import type { SheddingView } from "../cards/shedding";
import {
	backgammonSituations,
	COACH_GAMES,
	COACH_TIPS,
	type CoachProgress,
	coachGameOf,
	coachStep,
	endCoachGame,
	parseCoachMemory,
	pestenSituations,
	resetCoach,
	skipCoach,
	yatzySituations,
} from "../coach";
import { DICE_ENGINE, type DiceGameState } from "../dice/engine";
import type { ScoresheetView } from "../dice/scoresheet";
import { mulberry32 } from "../random";

const fresh: CoachProgress = {
	game: null,
	seen: [],
	skipped: false,
	over: false,
};

describe("coach steps", () => {
	it("shows the first unseen tip whose situation holds and records it", () => {
		const step = coachStep(fresh, "g1", ["b", "a"], null);
		expect(step.showing).toBe("b");
		expect(step.progress).toEqual({
			game: "g1",
			seen: ["b"],
			skipped: false,
			over: false,
		});
	});

	it("keeps a tip on show while its situation lasts, then hides it for good", () => {
		let step = coachStep(fresh, "g1", ["a"], null);
		step = coachStep(step.progress, "g1", ["a"], step.showing);
		expect(step.showing).toBe("a");
		step = coachStep(step.progress, "g1", [], step.showing);
		expect(step.showing).toBeNull();
		step = coachStep(step.progress, "g1", ["a"], step.showing);
		expect(step.showing).toBeNull();
	});

	it("shows at most three tips in a first game, each once", () => {
		for (const tips of Object.values(COACH_TIPS)) {
			expect(new Set(tips).size).toBe(tips.length);
			expect(tips.length).toBeLessThanOrEqual(3);
			let progress = fresh;
			const shown: string[] = [];
			// Every situation holds on every turn; each tip is dismissed at once.
			for (let turn = 0; turn < 20; turn++) {
				const step = coachStep(progress, "g1", tips, null);
				if (step.showing) shown.push(step.showing);
				progress = step.progress;
			}
			expect(shown).toEqual([...tips]);
		}
	});

	it("lets a tip that matters more take over from the one on show", () => {
		let step = coachStep<string>(fresh, "g1", ["b"], null);
		// "a" now holds too and counts first: it shows at once.
		step = coachStep(step.progress, "g1", ["a", "b"], step.showing);
		expect(step.showing).toBe("a");
		expect(step.progress.seen).toEqual(["b", "a"]);
		// A tip that counts less waits until the one on show is gone.
		step = coachStep(step.progress, "g1", ["a", "c"], step.showing);
		expect(step.showing).toBe("a");
		step = coachStep(step.progress, "g1", ["c"], step.showing);
		expect(step.showing).toBe("c");
	});

	it("moves on to the next tip once a dismissed one is seen", () => {
		const first = coachStep(fresh, "g1", ["a", "b"], null);
		// Dismissing drops what is showing; the tip is already recorded as seen.
		const next = coachStep(first.progress, "g1", ["a", "b"], null);
		expect(next.showing).toBe("b");
	});

	it("shows nothing in a second game", () => {
		const first = coachStep(fresh, "g1", ["a"], null);
		expect(coachStep(first.progress, "g2", ["b"], null).showing).toBeNull();
	});

	it("counts a game restarted before any tip as the first game", () => {
		// The first game is on screen, but nothing has been rolled yet.
		const seen = coachStep(fresh, "g1", [], null);
		expect(seen).toEqual({
			showing: null,
			progress: { ...fresh, game: "g1" },
		});
		// Restarted: the second game rolls, and still shows no tip.
		expect(coachStep(seen.progress, "g2", ["a"], null).showing).toBeNull();
	});

	it("shows nothing once the first game ends, even a rematch at the same table", () => {
		const first = coachStep(fresh, "t1", ["a"], null);
		const ended = endCoachGame(first.progress, "t1");
		expect(coachStep(ended, "t1", ["b"], null).showing).toBeNull();
		// A game no tip showed in leaves the coach waiting.
		expect(endCoachGame(fresh, "t1")).toBe(fresh);
	});

	it("shows nothing after Skip tips, until Show tips again", () => {
		const first = coachStep(fresh, "g1", ["a"], null);
		const skipped = skipCoach(first.progress);
		expect(coachStep(skipped, "g1", ["b"], null).showing).toBeNull();
		const memory = resetCoach({ yatzy: skipped }, "yatzy");
		expect(coachStep(memory.yatzy ?? fresh, "g2", ["a"], null).showing).toBe(
			"a",
		);
	});

	it("shows nothing to a player who has finished this game, and leaves the coach as it was", () => {
		expect(coachStep(fresh, "g1", ["a"], null, true)).toEqual({
			showing: null,
			progress: fresh,
		});
		const first = coachStep(fresh, "g1", ["a"], null);
		expect(coachStep(first.progress, "g1", ["a"], "a", true)).toEqual({
			showing: null,
			progress: first.progress,
		});
	});

	it("still shows tips to a player who has not finished this game", () => {
		expect(coachStep(fresh, "g1", ["a"], null, false).showing).toBe("a");
	});

	it("shows tips again to a player who has finished this game once they ask", () => {
		const memory = resetCoach({}, "pesten");
		const step = coachStep(memory.pesten ?? fresh, "g1", ["a"], null, true);
		expect(step.showing).toBe("a");
		expect(step.progress).toEqual({
			game: "g1",
			seen: ["a"],
			skipped: false,
			over: false,
			again: true,
		});
		// Once that game ends, the tips are over again.
		const ended = endCoachGame(step.progress, "g1");
		expect(coachStep(ended, "g2", ["b"], null, true).showing).toBeNull();
	});

	it("reads stored memory and drops what it cannot read", () => {
		expect(
			parseCoachMemory({
				pesten: { game: "t:1", seen: ["playCard"], skipped: false },
				yatzy: { game: 3, seen: [], skipped: false },
				other: { game: null, seen: [], skipped: true },
			}),
		).toEqual({
			pesten: { game: "t:1", seen: ["playCard"], skipped: false, over: false },
		});
		expect(parseCoachMemory("nope")).toEqual({});
		expect(
			parseCoachMemory({
				yatzy: { game: null, seen: [], skipped: false, again: true },
				pesten: { game: null, seen: [], skipped: false, again: "yes" },
			}),
		).toEqual({
			yatzy: { game: null, seen: [], skipped: false, over: false, again: true },
			pesten: { game: null, seen: [], skipped: false, over: false },
		});
	});

	it("lists every coached game", () => {
		expect([...COACH_GAMES].sort()).toEqual(Object.keys(COACH_TIPS).sort());
	});

	it("tells which coached game a finished session was", () => {
		expect(coachGameOf("backgammon", null)).toBe("backgammon");
		expect(coachGameOf("card-games", "pesten")).toBe("pesten");
		expect(coachGameOf("dice-games", "yatzy")).toBe("yatzy");
		expect(coachGameOf("card-games", "yatzy")).toBeNull();
		expect(coachGameOf("dice-games", "mexen")).toBeNull();
		expect(coachGameOf("card-games", null)).toBeNull();
		expect(coachGameOf("chess", null)).toBeNull();
	});
});

describe("Pesten tips", () => {
	const state = CARD_ENGINE.create(
		"pesten",
		[],
		2,
		mulberry32(4),
		0,
	) as CardGameState;
	const view = CARD_ENGINE.view("pesten", [], state, 0) as SheddingView;

	it("offer playing a card when one fits, drawing when none does", () => {
		const playable = { ...view, legal: [view.hand[0]] };
		expect(pestenSituations(playable, 0, 2)).toEqual(["playCard"]);
		const stuck = { ...view, legal: [], canDraw: true };
		expect(pestenSituations(stuck, 0, 2)).toEqual(["drawCard"]);
	});

	it("warn about calling last card with two cards left, when the table plays it", () => {
		const twoLeft = {
			...view,
			hand: view.hand.slice(0, 2),
			legal: [view.hand[0]],
		};
		expect(pestenSituations(twoLeft, 0, 2)).toEqual(["lastCard", "playCard"]);
		expect(pestenSituations(twoLeft, 0, null)).toEqual(["playCard"]);
	});

	it("say nothing on someone else's turn", () => {
		expect(pestenSituations({ ...view, turn: 1 }, 0, 2)).toEqual([]);
	});
});

describe("Yatzy tips", () => {
	const random = mulberry32(9);
	const created = DICE_ENGINE.create(
		"yatzy",
		[],
		2,
		random,
		0,
	) as DiceGameState;
	const view = (state: DiceGameState, seat = 0) =>
		DICE_ENGINE.view("yatzy", [], state, seat) as ScoresheetView;

	it("say nothing before the first roll or on another turn", () => {
		expect(yatzySituations(view(created), 0)).toEqual([]);
		const rolled = DICE_ENGINE.apply(
			"yatzy",
			[],
			created,
			0,
			{ type: "roll", keep: [] },
			random,
		);
		expect(yatzySituations(view(rolled, 1), 1)).toEqual([]);
	});

	it("offer holding dice after a roll and a box once the rolls are spent", () => {
		let state = DICE_ENGINE.apply(
			"yatzy",
			[],
			created,
			0,
			{ type: "roll", keep: [] },
			random,
		);
		expect(yatzySituations(view(state), 0)).toEqual(["keepDice"]);
		for (const _ of [1, 2]) {
			state = DICE_ENGINE.apply(
				"yatzy",
				[],
				state,
				0,
				{ type: "roll", keep: [] },
				random,
			);
		}
		expect(yatzySituations(view(state), 0)).toEqual(["scoreBox"]);
	});

	it("explain the top bonus once a top box is filled", () => {
		const rolled = { ...view(created), rollsUsed: 1 };
		const filled = {
			...rolled,
			sheets: rolled.sheets.map((sheet, seat) =>
				seat === 0 ? { ...sheet, scores: { ones: 3 } } : sheet,
			),
		};
		expect(yatzySituations(filled, 0)).toEqual(["upperBonus", "keepDice"]);
	});

	it("show the score box hint on the last roll even while the top bonus tip is up", () => {
		const second = {
			...view(created),
			rollsUsed: 2,
			sheets: view(created).sheets.map((sheet, seat) =>
				seat === 0 ? { ...sheet, scores: { ones: 3 } } : sheet,
			),
		};
		// Holding dice was explained on an earlier turn.
		const earlier = { ...fresh, game: "g1", seen: ["keepDice"] };
		let step = coachStep(earlier, "g1", yatzySituations(second, 0), null);
		expect(step.showing).toBe("upperBonus");
		const last = { ...second, rollsUsed: second.rollsPerTurn };
		step = coachStep(
			step.progress,
			"g1",
			yatzySituations(last, 0),
			step.showing,
		);
		expect(step.showing).toBe("scoreBox");
	});
});

describe("Backgammon tips", () => {
	const start = createInitialBackgammonState();

	it("explain moving on the player's first roll only", () => {
		expect(backgammonSituations(start, "white")).toEqual([]);
		const rolled = withBackgammonDice(start, [3, 1]);
		expect(backgammonSituations(rolled, "white")).toEqual(["firstRoll"]);
		expect(
			backgammonSituations({ ...rolled, activeColor: "black" }, "white"),
		).toEqual([]);
	});

	it("explain entering from the bar after a hit", () => {
		const hit: BackgammonTurnState = withBackgammonDice(
			{ ...start, bar: { white: 1, black: 0 } },
			[4, 2],
		);
		expect(backgammonSituations(hit, "white")[0]).toBe("onBar");
	});

	it("explain bearing off once every checker is home", () => {
		const home: BackgammonTurnState = withBackgammonDice(
			{
				...start,
				points: start.points.map((point) =>
					point.color === "white"
						? point.point === 6
							? { ...point, count: 15 }
							: { point: point.point, count: 0 }
						: point,
				),
			},
			[6, 5],
		);
		expect(backgammonSituations(home, "white")[0]).toBe("bearOff");
	});
});
