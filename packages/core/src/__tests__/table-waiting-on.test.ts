import { describe, expect, it } from "vitest";
import { CARD_ENGINE, type CardGameState } from "../cards/engine";
import { DICE_ENGINE } from "../dice/engine";
import { mulberry32 } from "../random";

const random = () => mulberry32(7);

function cards(gameId: string, seats = 4, options: string[] = []) {
	return CARD_ENGINE.create(gameId, options, seats, random(), 0);
}

describe("waitingOn", () => {
	it("waits on the seat whose turn it is in a turn-by-turn card game", () => {
		const state = cards("pesten", 3);
		expect(CARD_ENGINE.waitingOn(state)).toEqual([
			(state as Extract<CardGameState, { family: "shedding" }>).turn,
		]);
	});

	it("waits on every seat yet to stake at a bank table", () => {
		const state = cards("eenentwintigen", 3) as Extract<
			CardGameState,
			{ family: "bank" }
		>;
		expect(state.phase).toBe("stake");
		expect(CARD_ENGINE.waitingOn(state)).toEqual([0, 1, 2]);
		state.stakes[1] = 1;
		expect(CARD_ENGINE.waitingOn(state)).toEqual([0, 2]);
	});

	it("waits on every seat yet to pass while cards are passed", () => {
		const state = cards("hartenjagen") as Extract<
			CardGameState,
			{ family: "tricks" }
		>;
		expect(state.phase).toBe("passing");
		state.passing[2] = [];
		expect(CARD_ENGINE.waitingOn(state)).toEqual([0, 1, 3]);
	});

	it("waits on the players still to answer a knock", () => {
		const state = cards("toepen") as Extract<
			CardGameState,
			{ family: "tricks" }
		>;
		const knocking = {
			...state,
			phase: "knocking",
			knock: { by: 0, asked: [1, 2, 3], answers: [null, "stay", null, null] },
		} as typeof state;
		expect(CARD_ENGINE.waitingOn(knocking)).toEqual([2, 3]);
	});

	it("waits on the seat laying off in gin rummy", () => {
		const state = cards("gin-rummy", 2) as Extract<
			CardGameState,
			{ family: "gin" }
		>;
		expect(
			CARD_ENGINE.waitingOn({ ...state, phase: "layoff", turn: 1 }),
		).toEqual([1]);
	});

	it("waits on nobody between rounds or once a game is over", () => {
		const tricks = cards("klaverjassen") as Extract<
			CardGameState,
			{ family: "tricks" }
		>;
		expect(CARD_ENGINE.waitingOn({ ...tricks, phase: "roundOver" })).toEqual(
			[],
		);
		const rummy = cards("jokeren", 2);
		expect(CARD_ENGINE.waitingOn({ ...rummy, phase: "finished" })).toEqual([]);
	});

	it("waits on the thrower in every dice game while it is played", () => {
		for (const gameId of ["yatzy", "tienduizend", "mexen", "liars-dice"]) {
			const state = DICE_ENGINE.create(gameId, [], 2, random(), 1);
			expect(DICE_ENGINE.waitingOn(state), gameId).toEqual([state.turn]);
			expect(
				DICE_ENGINE.waitingOn({ ...state, phase: "finished" }),
				gameId,
			).toEqual([]);
		}
	});
});
