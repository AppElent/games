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
	winners: [],
	paused: false,
	deadline: 10_000,
	turn: { ticks: [false, false] },
	...over,
});

describe("clockSoundState", () => {
	it("sounds a word guessed, with no round won", () => {
		const player = { myTeam: 0, describing: false };
		expect(
			soundCues(
				clockSoundState(clock(), player),
				clockSoundState(clock({ turn: { ticks: [true, false] } }), player),
			),
		).toEqual(["wordGuessed"]);
	});

	it("wins for the winning team only, and never for a teamless viewer", () => {
		const done = clock({ phase: "finished", winners: [1] });
		expect(clockSoundState(done, { myTeam: 1, describing: false }).won).toBe(
			true,
		);
		expect(clockSoundState(done, { myTeam: 0, describing: false }).won).toBe(
			false,
		);
		expect(
			clockSoundState(done, { myTeam: null, describing: false }).won,
		).toBeUndefined();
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

	it("gives a spectator nothing, not even a co-op win", () => {
		const won = { ...room, phase: "finished", coopResult: "won" as const };
		expect(hitsterSoundState(won, "me").won).toBe(true);
		expect(hitsterSoundState(won, "watcher")).toEqual({});
		expect(hitsterSoundState(won, null)).toEqual({});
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
