import { describe, expect, it } from "vitest";
import {
	AVATAR_MOTIFS,
	avatarSvg,
	hueFor,
	initialOf,
	isAvatarMotif,
	isPlayerHue,
	PLAYER_HUES,
	resolveAvatar,
} from "../avatars";

describe("avatars", () => {
	it("has the 24 motifs of the contact sheet, in its order", () => {
		expect(AVATAR_MOTIFS).toEqual([
			"cat",
			"bear",
			"fox",
			"owl",
			"frog",
			"rabbit",
			"panda",
			"robot",
			"ghost",
			"alien",
			"octopus",
			"chick",
			"rocket",
			"planet",
			"star",
			"moon",
			"sun",
			"bolt",
			"crown",
			"die",
			"cactus",
			"mushroom",
			"headphones",
			"pawn",
		]);
		for (const motif of AVATAR_MOTIFS) {
			const svg = avatarSvg(resolveAvatar("Eric", { avatar: motif }));
			expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 64 64">.*<\/svg>$/);
			expect(svg).not.toContain("var(");
		}
	});

	it("gives a player without a pick their initial on a hue from their name", () => {
		// kit.js hueFor, so the study and the app agree.
		expect(hueFor("Eric")).toBe(hueFor("Eric"));
		expect(PLAYER_HUES).toContain(hueFor("Noor"));
		expect(resolveAvatar("noor")).toEqual({
			hue: hueFor("noor"),
			motif: null,
			initial: "N",
		});
		expect(resolveAvatar("Sam", { avatar: "fox", hue: "pink" })).toEqual({
			hue: "pink",
			motif: "fox",
			initial: "S",
		});
		expect(initialOf("  ")).toBe("?");
		expect(avatarSvg(resolveAvatar("<b>"))).toContain("&lt;");
	});

	it("matches the study's hash", () => {
		let h = 0;
		for (const c of "Daan") h = (h * 31 + c.charCodeAt(0)) >>> 0;
		expect(hueFor("Daan")).toBe(PLAYER_HUES[h % 6]);
	});

	it("checks stored values", () => {
		expect(isAvatarMotif("fox")).toBe(true);
		expect(isAvatarMotif("toString")).toBe(false);
		expect(isPlayerHue("violet")).toBe(true);
		expect(isPlayerHue("red")).toBe(false);
	});
});
