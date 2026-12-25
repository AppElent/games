import { describe, expect, it } from "vitest";
import {
	dueTick,
	readSoundSetting,
	reconcileSound,
	soundCues,
	stopsWinSounds,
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

describe("dueTick", () => {
	it("ticks each of the last five seconds once, counting down", () => {
		expect(dueTick(10_000, 4_900, null)).toBeNull();
		expect(dueTick(10_000, 5_050, null)).toBe(5);
		expect(dueTick(10_000, 5_150, 5)).toBeNull();
		expect(dueTick(10_000, 6_000, 5)).toBe(4);
		expect(dueTick(10_000, 10_000, null)).toBeNull();
	});

	it("skips a late tick and never repeats one after the clock is set back", () => {
		expect(dueTick(10_000, 5_500, null)).toBeNull();
		expect(dueTick(10_000, 5_100, 4)).toBeNull();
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
