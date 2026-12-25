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

function playerAt(index: number) {
	const results = jest.mocked(createAudioPlayer).mock.results;
	return results.at(index)?.value as { play: jest.Mock; pause: jest.Mock };
}

/** A fresh copy of the module, without players or audio mode from earlier tests. */
function freshModule(): typeof import("./cue") {
	let loaded: typeof import("./cue") | undefined;
	jest.isolateModules(() => {
		loaded = require("./cue");
	});
	return loaded as typeof import("./cue");
}

const freshCue = () => freshModule().cue;

/** Lets the ambient session land, which the first sound waits for. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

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

	it("plays in the ambient session, so the silent switch mutes it", async () => {
		cue("deal");
		await settle();
		expect(setAudioModeAsync).toHaveBeenCalledWith(AMBIENT_AUDIO_MODE);
		expect(createAudioPlayer).toHaveBeenCalledTimes(1);
		expect(AMBIENT_AUDIO_MODE).toMatchObject({
			playsInSilentMode: false,
			interruptionMode: "mixWithOthers",
		});
	});

	it("plays nothing until the ambient session is set", async () => {
		let land: () => void = () => {};
		jest.mocked(setAudioModeAsync).mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					land = resolve;
				}),
		);
		cue("deal");
		await settle();
		expect(createAudioPlayer).not.toHaveBeenCalled();
		land();
		await settle();
		expect(createAudioPlayer).toHaveBeenCalledTimes(1);
	});

	it("keeps the haptic but no sound with Sound off", async () => {
		writeText("arcade:sound", "off");
		freshCue()("gameWon");
		await settle();
		expect(createAudioPlayer).not.toHaveBeenCalled();
		expect(notificationAsync).toHaveBeenCalledTimes(1);
		writeText("arcade:sound", "on");
	});

	it("plays every sound of a change but buzzes once", async () => {
		freshModule().cues(["wordGuessed", "roundWon", "yourTurn"]);
		await settle();
		expect(createAudioPlayer).toHaveBeenCalledTimes(3);
		expect(hapticCalls()).toBe(1);
	});

	it("cuts a win sound when the next round starts, not for an error", async () => {
		const { cues } = freshModule();
		cues(["gameWon"]);
		await settle();
		const win = playerAt(-1);
		cues(["error"]);
		expect(win.pause).not.toHaveBeenCalled();
		cues(["deal"]);
		expect(win.pause).toHaveBeenCalled();
	});

	it("drops a win still waiting for the session once the next round starts", async () => {
		let land: () => void = () => {};
		jest.mocked(setAudioModeAsync).mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					land = resolve;
				}),
		);
		const { cues } = freshModule();
		cues(["gameWon"]);
		cues(["deal"]);
		await settle();
		expect(createAudioPlayer).not.toHaveBeenCalled();
		land();
		await settle();
		// Only the deal plays: the win was cut before it could start.
		expect(createAudioPlayer).toHaveBeenCalledTimes(1);
	});
});

describe("buzzingCue", () => {
	it("buzzes once per change, for its weightiest moment", () => {
		expect(buzzingCue(["diceRoll", "yourTurn"])).toBe("yourTurn");
		expect(buzzingCue(["wordGuessed", "roundWon"])).toBe("roundWon");
		expect(buzzingCue(["deal", "playCard"])).toBeNull();
	});
});
