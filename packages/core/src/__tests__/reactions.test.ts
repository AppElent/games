import { describe, expect, it } from "vitest";
import {
	REACTION_COOLDOWN_MS,
	REACTION_SHOW_MS,
	reactionCoolingDown,
	reactionShowMs,
	siteAddress,
	TV_NAME_MAX_LENGTH,
	tvName,
} from "../reactions";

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

describe("reactionShowMs", () => {
	it("gives a live reaction nearly the full time, and never more", () => {
		expect(reactionShowMs(10_000, 10_050)).toBe(REACTION_SHOW_MS - 50);
		expect(reactionShowMs(10_000, 9_000)).toBe(REACTION_SHOW_MS);
	});

	it("trims a late one and skips an old one", () => {
		expect(reactionShowMs(10_000, 11_500)).toBe(REACTION_SHOW_MS - 1_500);
		expect(reactionShowMs(10_000, 70_000)).toBeLessThanOrEqual(0);
	});
});

describe("siteAddress", () => {
	it("names the production site", () => {
		expect(siteAddress("https://arcade-club.appelent.nl", "/tv")).toBe(
			"arcade-club.appelent.nl/tv",
		);
	});

	it("names staging, a preview and local dev as themselves", () => {
		expect(siteAddress("https://arcade-club-stg.appelent.nl/", "/tv")).toBe(
			"arcade-club-stg.appelent.nl/tv",
		);
		expect(
			siteAddress("https://arcadeclub-pr-42.appelent.workers.dev", "/join"),
		).toBe("arcadeclub-pr-42.appelent.workers.dev/join");
		expect(siteAddress("http://localhost:3000", "/join")).toBe(
			"localhost:3000/join",
		);
	});

	it("is the bare path without an origin", () => {
		expect(siteAddress("", "/tv")).toBe("/tv");
	});
});
