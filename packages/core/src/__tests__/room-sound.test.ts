import { describe, expect, it } from "vitest";
import { bluffDiceSoundState, signalWordsSoundState } from "../room-sound";
import { signalSeat } from "../signal-words";
import { soundCues } from "../sound";

describe("bluffDiceSoundState", () => {
	const state = (over: Partial<Parameters<typeof bluffDiceSoundState>[0]>) => ({
		phase: "claim",
		roundNumber: 1,
		turnOrder: ["me", "you"],
		activeIndex: 1,
		...over,
	});

	it("rolls each round, sounds the turn and the win", () => {
		expect(
			soundCues(
				bluffDiceSoundState(state({}), "me"),
				bluffDiceSoundState(state({ roundNumber: 2, activeIndex: 0 }), "me"),
			),
		).toEqual(["diceRoll", "yourTurn"]);
		expect(
			soundCues(
				bluffDiceSoundState(state({}), "me"),
				bluffDiceSoundState(
					state({ phase: "finished", winnerParticipantId: "me" }),
					"me",
				),
			),
		).toEqual(["gameWon"]);
	});

	it("rolls the opening dice of a rematch", () => {
		expect(
			soundCues(
				bluffDiceSoundState(
					state({
						phase: "finished",
						roundNumber: 4,
						winnerParticipantId: "me",
					}),
					"me",
				),
				bluffDiceSoundState(state({ roundNumber: 1 }), "me"),
			),
		).toContain("diceRoll");
	});

	it("gives a viewer without a seat only the rolls", () => {
		expect(bluffDiceSoundState(state({}), "stranger")).toEqual({ rolls: 1 });
	});
});

describe("signalWordsSoundState", () => {
	const board = {
		phase: "guess",
		currentTeam: "red" as const,
		revealed: [true, true, false],
		revealedRoles: ["red", "blue", null] as const,
	};

	it("counts only the viewer's team's cards", () => {
		expect(signalWordsSoundState(board, signalSeat("red", false)).guessed).toBe(
			1,
		);
	});

	it("is the guessers' turn in the guess phase and the clue giver's in the clue phase", () => {
		expect(signalWordsSoundState(board, signalSeat("red", false)).myTurn).toBe(
			true,
		);
		expect(signalWordsSoundState(board, signalSeat("red", true)).myTurn).toBe(
			false,
		);
		expect(
			signalWordsSoundState(
				{ ...board, phase: "clue" },
				signalSeat("red", true),
			).myTurn,
		).toBe(true);
	});

	it("is silent for a viewer on no team", () => {
		expect(signalWordsSoundState(board, undefined)).toEqual({});
	});
});
