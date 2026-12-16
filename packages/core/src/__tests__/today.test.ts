import { describe, expect, it } from "vitest";
import { gameArt } from "../game-art";
import { sections, welcomeState } from "../today";

describe("Today", () => {
	it("covers the illustrated catalog once", () => {
		expect(Object.values(sections).flat().sort()).toEqual(
			Object.keys(gameArt).sort(),
		);
	});
	it("retires the welcome card on the third distinct finish or dismissal", () => {
		expect(welcomeState(null)).toEqual([]);
		expect(welcomeState({}, ["a", "a"])).toEqual(["a"]);
		expect(welcomeState(["a"], ["a", "b"])).toEqual(["a", "b"]);
		expect(welcomeState(["a", "b"], ["c"])).toBe(true);
		expect(welcomeState(true, ["a"])).toBe(true);
	});
});
