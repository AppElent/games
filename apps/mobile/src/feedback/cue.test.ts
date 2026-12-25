import { SOUND_EVENTS } from "@arcadeclub/core/sound";
import { createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { impactAsync, notificationAsync, selectionAsync } from "expo-haptics";
import { writeText } from "../storage/local-store";
import { buzzingCue, HAPTIC_FOR_CUE } from "./cue";
import { haptics } from "./haptics";
import { AMBIENT_AUDIO_MODE } from "./sound";

const hapticCalls = () =>
	[impactAsync, notificationAsync, selectionAsync].reduce(
		(sum, fn) => sum + jest.mocked(fn).mock.calls.length,
		0,
	);

function lastPlayer() {
	const results = jest.mocked(createAudioPlayer).mock.results;
	return results.at(-1)?.value as { play: jest.Mock };
}

/** A fresh copy of the module, without players or audio mode from earlier tests. */
function freshCue(): typeof import("./cue").cue {
	let loaded: typeof import("./cue") | undefined;
	jest.isolateModules(() => {
		loaded = require("./cue");
	});
	return (loaded as typeof import("./cue")).cue;
}

describe("cue", () => {
	let cue: typeof import("./cue").cue;
	beforeEach(() => {
		jest.clearAllMocks();
		cue = freshCue();
	});

	it.each(SOUND_EVENTS)("%s fires at most one haptic", (event) => {
		cue(event);
		expect(hapticCalls()).toBeLessThanOrEqual(1);
		expect(hapticCalls()).toBe(HAPTIC_FOR_CUE[event] ? 1 : 0);
	});

	it("maps every haptic to a named pattern", () => {
		for (const name of Object.values(HAPTIC_FOR_CUE)) {
			expect(haptics).toHaveProperty(name);
		}
	});

	it("gives the six announced moments a haptic", () => {
		for (const event of [
			"yourTurn",
			"countdown",
			"wordGuessed",
			"correctPlacement",
			"roundWon",
			"gameWon",
		] as const) {
			expect(HAPTIC_FOR_CUE[event]).toBeDefined();
		}
	});

	it("plays in the ambient session, so the silent switch mutes it", () => {
		cue("deal");
		expect(setAudioModeAsync).toHaveBeenCalledWith(AMBIENT_AUDIO_MODE);
		expect(AMBIENT_AUDIO_MODE).toMatchObject({
			playsInSilentMode: false,
			interruptionMode: "mixWithOthers",
		});
	});

	it("keeps the haptic but no sound with Sound off", () => {
		writeText("arcade:sound", "off");
		freshCue()("gameWon");
		expect(createAudioPlayer).not.toHaveBeenCalled();
		expect(notificationAsync).toHaveBeenCalledTimes(1);
		writeText("arcade:sound", "on");
	});

	it("leaves a room-wide sound to the TV while one is open", () => {
		cue("wordGuessed", { tvOpen: true });
		expect(createAudioPlayer).not.toHaveBeenCalled();
		expect(notificationAsync).toHaveBeenCalledTimes(1);
		cue("yourTurn", { tvOpen: true });
		expect(lastPlayer().play).toHaveBeenCalled();
	});
});

describe("buzzingCue", () => {
	it("buzzes once per change, for its weightiest moment", () => {
		expect(buzzingCue(["diceRoll", "yourTurn"])).toBe("yourTurn");
		expect(buzzingCue(["wordGuessed", "roundWon"])).toBe("roundWon");
		expect(buzzingCue(["deal", "playCard"])).toBeNull();
	});
});
