import { describe, expect, it } from "vitest";
import { en as enMessages } from "../i18n/en";
import { profile as en } from "../i18n/en/profile";
import { profile as nl } from "../i18n/nl/profile";
import {
	avatarLabel,
	gameRecord,
	namedRecentPlayers,
	recentGameName,
	recentPlayersLine,
	recentResult,
} from "../profile-text";

const named = (...names: string[]) => names.map((name) => ({ name }));

describe("profile text", () => {
	it.each(["2nd", "12th", "13th", "21st", "22nd", "23rd"])(
		"formats %s place",
		(label) => {
			const position = Number.parseInt(label, 10);
			expect(recentResult(en.me, "lost", null, { position, count: 24 })).toBe(
				`${label} of 24`,
			);
			expect(recentResult(nl.me, "lost", null, { position, count: 24 })).toBe(
				`${position}e van 24`,
			);
		},
	);
	it("rounds completed game win rates and omits the rate without games", () => {
		expect(gameRecord(en.me, { played: 0, won: 0 })).toBe("0 played · 0 won");
		expect(gameRecord(en.me, { played: 3, won: 0 })).toBe(
			"3 played · 0 won (0%)",
		);
		expect(gameRecord(nl.me, { played: 3, won: 2 })).toBe(
			"3 gespeeld · 2 gewonnen (67%)",
		);
		expect(gameRecord(en.me, { played: 4, won: 4 })).toBe(
			"4 played · 4 won (100%)",
		);
	});

	it("labels an avatar by colour and motif", () => {
		expect(avatarLabel(en.me, "pink", "fox")).toBe("Pink · Fox");
		expect(avatarLabel(nl.me, "pink", "fox")).toBe("Roze · Vos");
	});

	it("names up to three players and counts the rest", () => {
		expect(recentPlayersLine(en.me, "en", [], 0)).toBe("Solo");
		expect(recentPlayersLine(en.me, "en", named("Daan"), 1)).toBe("With Daan");
		expect(
			recentPlayersLine(en.me, "en", named("Mila", "Jesse", "Sam"), 3),
		).toBe("With Mila, Jesse and Sam");
		expect(
			recentPlayersLine(en.me, "en", named("Noor", "Daan", "Mila", "Jo"), 5),
		).toBe("With Noor, Daan, Mila and 2 more");
		expect(recentPlayersLine(nl.me, "nl", [], 2)).toBe("Met 2 andere spelers");
	});

	it("says how a game ended", () => {
		expect(recentResult(en.me, "solved", 588)).toBe("Solved 9:48");
		expect(recentResult(en.me, "solved", null)).toBe("Finished");
		expect(recentResult(nl.me, "lost", null)).toBe("Verloren");
	});

	it("names the game at a table and the computer players", () => {
		expect(recentGameName(enMessages, "dice-games", "mexen")).toBe("Mexico");
		expect(recentGameName(enMessages, "card-games", "pesten")).toBe("Pesten");
		expect(recentGameName(enMessages, "chess", null)).toBe(
			enMessages.catalog.chess.title,
		);
		expect(
			namedRecentPlayers(enMessages, [
				{ name: null, botIndex: 1 },
				{ name: "Noor", botIndex: null },
			]).map((player) => player.name),
		).toEqual(["Bram", "Noor"]);
	});
});
