import { describe, expect, it } from "vitest";
import {
	createReactionClock,
	REACTION_COOLDOWN_MS,
	REACTION_SHOW_MS,
	reactionCoolingDown,
	TV_NAME_MAX_LENGTH,
	tvName,
} from "../reactions";
import { roomHue, roomInitial } from "../room-avatar";

describe("tvName", () => {
	it("cuts a 40-character name to 20", () => {
		const name = "A".repeat(40);
		expect(tvName(name)).toHaveLength(TV_NAME_MAX_LENGTH);
	});

	it("keeps a short name and never splits an emoji", () => {
		expect(tvName("  Noor ")).toBe("Noor");
		const emoji = `${"x".repeat(19)}🎉🎉`;
		expect(tvName(emoji)).toBe(`${"x".repeat(19)}🎉`);
	});
});

describe("reactionCoolingDown", () => {
	it("blocks for two seconds after the last reaction", () => {
		expect(reactionCoolingDown(undefined, 0)).toBe(false);
		expect(reactionCoolingDown(1000, 1000 + REACTION_COOLDOWN_MS - 1)).toBe(
			true,
		);
		expect(reactionCoolingDown(1000, 1000 + REACTION_COOLDOWN_MS)).toBe(false);
	});
});

describe("room avatar fallback", () => {
	it("gives a name the same hue every time, and its initial", () => {
		expect(roomHue("Noor")).toBe(roomHue("Noor"));
		expect(roomInitial(" noor")).toBe("N");
		expect(roomInitial("")).toBe("?");
	});
});

describe("createReactionClock", () => {
	it("gives live reactions the full time on a device 5 s fast", () => {
		let t = 105_000; // device time, 5 s ahead of the server
		const clock = createReactionClock(() => t);
		expect(clock.judge([100_000])).toEqual([REACTION_SHOW_MS]);
		t += 10_000;
		expect(clock.judge([110_000])).toEqual([REACTION_SHOW_MS]);
	});

	it("drops a reconnect's old rows once the batch's live row sets the gap", () => {
		const clock = createReactionClock(() => 200_000);
		const [live, half, minute] = clock.judge([200_000, 170_000, 140_000]);
		expect(live).toBe(REACTION_SHOW_MS);
		expect(half).toBeLessThanOrEqual(0);
		expect(minute).toBeLessThanOrEqual(0);
	});

	it("trims a late arrival to what is left of its time", () => {
		let t = 0;
		const clock = createReactionClock(() => t);
		clock.learn(0);
		t = 10_000;
		expect(clock.judge([8_500])).toEqual([REACTION_SHOW_MS - 1_500]);
	});

	it("drops an old reaction delivered after the device slept", () => {
		let t = 0;
		const clock = createReactionClock(() => t);
		clock.judge([0]);
		// 61 s pass on the wall clock while the device sleeps.
		t = 61_000;
		expect(clock.judge([30_000])[0]).toBeLessThanOrEqual(0);
	});

	it("relearns the gap after the device steps its clock forward", () => {
		let t = 0;
		const clock = createReactionClock(() => t);
		clock.judge([0]);
		// The device jumps 60 s ahead; live reactions now look a minute old.
		t = 70_000;
		expect(clock.judge([10_000])[0]).toBeLessThanOrEqual(0);
		t = 75_000;
		expect(clock.judge([15_000])).toEqual([REACTION_SHOW_MS]);
		t = 80_000;
		expect(clock.judge([20_000])).toEqual([REACTION_SHOW_MS]);
	});
});
