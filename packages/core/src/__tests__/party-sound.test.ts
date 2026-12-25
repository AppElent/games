import { describe, expect, it } from "vitest";
import {
	clockCountdownEnd,
	clockSoundState,
	hitsterCountdownEnd,
	hitsterSoundState,
} from "../party-sound";
import { soundCues } from "../sound";

const clock = (over: Partial<Parameters<typeof clockSoundState>[0]> = {}) => ({
	phase: "describing",
	scores: [0, 0],
	winners: [],
	paused: false,
	deadline: 10_000,
	turn: { ticks: [false, false] },
	...over,
});

describe("clockSoundState", () => {
	it("sounds a word guessed and the team's round", () => {
		const player = { myTeam: 0, describing: false };
		expect(
			soundCues(
				clockSoundState(clock(), player),
				clockSoundState(
					clock({ turn: { ticks: [true, false] }, scores: [1, 0] }),
					player,
				),
			),
		).toEqual(["wordGuessed", "roundWon"]);
	});

	it("gives the TV every team's rounds and no turn or win", () => {
		const tv = clockSoundState(clock({ scores: [2, 3] }), null);
		expect(tv).toEqual({
			myTurn: undefined,
			guessed: 0,
			roundsWon: 5,
			won: undefined,
		});
	});

	it("counts down only while the clock runs", () => {
		expect(clockCountdownEnd(clock())).toBe(10_000);
		expect(clockCountdownEnd(clock({ paused: true }))).toBeNull();
	});
});

const recap = {
	roundNumber: 3,
	activeParticipantId: "me",
	placementCorrect: true,
	stealResults: [{ participantId: "thief", correct: true }],
};

describe("hitsterSoundState", () => {
	const room = {
		phase: "reveal",
		turnOrder: ["me", "thief"],
		activeIndex: 0,
	};

	it("sounds a right placement for the placer and a right steal for the thief", () => {
		expect(hitsterSoundState({ ...room, lastRecap: recap }, "me").placed).toBe(
			3,
		);
		expect(
			hitsterSoundState({ ...room, lastRecap: recap }, "thief").placed,
		).toBe(3);
		expect(
			hitsterSoundState(
				{ ...room, lastRecap: { ...recap, placementCorrect: false } },
				"me",
			).placed,
		).toBe(0);
	});

	it("gives the TV a round won when anyone won the card", () => {
		expect(
			hitsterSoundState(
				{ ...room, lastRecap: { ...recap, cardWonByParticipantId: "me" } },
				null,
			),
		).toEqual({ roundsWon: 3 });
	});

	it("counts down the turn timer while a song plays", () => {
		const playing = {
			...room,
			phase: "nowPlaying",
			turnTimerSeconds: 30,
			roundStartedAt: 1_000,
		};
		expect(hitsterCountdownEnd(playing)).toBe(31_000);
		expect(hitsterCountdownEnd({ ...playing, phase: "reveal" })).toBeNull();
	});
});
