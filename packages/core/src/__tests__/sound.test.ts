import { describe, expect, it } from "vitest";
import {
	countdownDelays,
	readSoundSetting,
	reconcileSound,
	soundCues,
	stopsWinSounds,
	tickStillDue,
} from "../sound";

describe("soundCues", () => {
	it("is silent on the first look at a game", () => {
		expect(soundCues(null, { deal: 1, myTurn: true, won: true })).toEqual([]);
	});

	it("plays a card, a roll and a deal when their counters change", () => {
		expect(soundCues({ plays: 1 }, { plays: 2 })).toEqual(["playCard"]);
		expect(soundCues({ rolls: 4 }, { rolls: 7 })).toEqual(["diceRoll"]);
		expect(soundCues({ plays: 9 }, { plays: 0 })).toEqual([]);
		expect(soundCues({ deal: 1, plays: 9 }, { deal: 2, plays: 0 })).toEqual([
			"deal",
		]);
	});

	it("says your turn only when the turn arrives", () => {
		expect(soundCues({ myTurn: false }, { myTurn: true })).toEqual([
			"yourTurn",
		]);
		expect(soundCues({ myTurn: true }, { myTurn: true })).toEqual([]);
		expect(soundCues({ myTurn: true }, { myTurn: false })).toEqual([]);
	});

	it("scores words, placements and rounds as they rise", () => {
		expect(soundCues({ guessed: 2 }, { guessed: 3 })).toEqual(["wordGuessed"]);
		expect(soundCues({ guessed: 3 }, { guessed: 0 })).toEqual([]);
		expect(soundCues({ placed: 0 }, { placed: 1 })).toEqual([
			"correctPlacement",
		]);
		expect(soundCues({ roundsWon: 0 }, { roundsWon: 1 })).toEqual(["roundWon"]);
	});

	it("lets a game won hide the round that won it and the next turn", () => {
		expect(
			soundCues(
				{ roundsWon: 2, won: false, myTurn: false },
				{ roundsWon: 3, won: true, myTurn: true },
			),
		).toEqual(["gameWon"]);
		expect(
			soundCues(
				{ guessed: 3, placed: 9, won: false },
				{ guessed: 4, placed: 10, won: true },
			),
		).toEqual(["gameWon"]);
	});

	it("ignores a field one side does not have", () => {
		expect(soundCues({}, { plays: 3, guessed: 1, won: true })).toEqual([]);
	});
});

describe("the setting", () => {
	it("defaults to on and lets the account win", () => {
		expect(readSoundSetting(undefined)).toBe("on");
		expect(readSoundSetting("off")).toBe("off");
		expect(reconcileSound("off", "on")).toBe("off");
		expect(reconcileSound("on", "on")).toBeNull();
		expect(reconcileSound(42, "off")).toBeNull();
	});
});

describe("countdownDelays", () => {
	it("ticks through the last five seconds and skips missed ones", () => {
		expect(countdownDelays(10_000, 0)).toEqual([5000, 6000, 7000, 8000, 9000]);
		expect(countdownDelays(10_000, 7_500)).toEqual([500, 1500]);
		expect(countdownDelays(10_000, 10_000)).toEqual([]);
	});

	it("drops a tick that comes too late, as after a suspended tab", () => {
		expect(tickStillDue(5000, 5100)).toBe(true);
		expect(tickStillDue(5000, 6000)).toBe(false);
	});
});

describe("stopsWinSounds", () => {
	it("lets whatever starts play again cut a win short", () => {
		expect(stopsWinSounds(["deal"])).toBe(true);
		expect(stopsWinSounds(["diceRoll"])).toBe(true);
		expect(stopsWinSounds(["yourTurn"])).toBe(true);
		expect(stopsWinSounds(["countdown"])).toBe(true);
	});

	it("keeps a win ringing through another win or an error", () => {
		expect(stopsWinSounds(["gameWon"])).toBe(false);
		expect(stopsWinSounds(["roundWon"])).toBe(false);
		expect(stopsWinSounds(["error"])).toBe(false);
		expect(stopsWinSounds([])).toBe(false);
	});
});
