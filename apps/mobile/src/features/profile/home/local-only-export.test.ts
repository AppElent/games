import {
	COMPUTER_COLOR,
	newLocalMatch,
} from "@arcadeclub/core/backgammon-local";
import {
	remove,
	STORAGE_KEYS,
	writeJson,
	writeText,
} from "../../../storage/local-store";
import { writeLocalMatch } from "../../backgammon/local/local-match-store";
import { startGuestDaily } from "../../sudoku/daily/daily-store";
import { readLocalOnlyExport } from "./local-only-export";

describe("local-only export", () => {
	beforeEach(() => {
		remove(STORAGE_KEYS.displayName);
		remove(STORAGE_KEYS.backgammonLocal);
		remove(STORAGE_KEYS.backgammonComputer);
		remove(STORAGE_KEYS.sudokuDaily);
		writeText(STORAGE_KEYS.seats, "[]");
		writeJson(STORAGE_KEYS.guest, { id: "guest-secret", displayName: "G" });
	});

	it("is empty on a phone that kept nothing", () => {
		expect(readLocalOnlyExport(null)).toEqual({
			displayName: null,
			backgammon: null,
			backgammonComputer: null,
			seats: [],
			sudoku: [],
			sudokuDaily: {},
		});
	});

	it("adds the daily Sudokus played as a guest", () => {
		startGuestDaily("2026-12-08", "save-1");
		expect(readLocalOnlyExport(null).sudokuDaily).toEqual({
			"2026-12-08": { counted: false, saveId: "save-1" },
		});
	});

	it("adds the typed name, the backgammon matches and the seats", () => {
		writeText(STORAGE_KEYS.displayName, " Eric ");
		const match = newLocalMatch(5);
		writeLocalMatch(match);
		const computer = newLocalMatch(6, undefined, {
			color: COMPUTER_COLOR,
			strength: "hard",
		});
		writeLocalMatch(computer);
		writeJson(STORAGE_KEYS.seats, [
			{
				sessionId: "s1",
				participantId: "p1",
				gameType: "hitster",
				joinedAt: 3,
				seatSecret: "seat-secret",
			},
		]);

		const data = readLocalOnlyExport(null);
		expect(data.displayName).toBe("Eric");
		expect(data.backgammon).toEqual(match);
		expect(data.backgammonComputer).toEqual(computer);
		expect(data.seats).toEqual([
			{
				sessionId: "s1",
				participantId: "p1",
				gameType: "hitster",
				joinedAt: 3,
			},
		]);
	});

	it("never holds the guest id or a seat secret", () => {
		writeJson(STORAGE_KEYS.seats, [
			{
				sessionId: "s1",
				participantId: "p1",
				gameType: "hitster",
				joinedAt: 3,
				seatSecret: "seat-secret",
			},
		]);
		const file = JSON.stringify(readLocalOnlyExport(null));
		expect(file).not.toContain("guest-secret");
		expect(file).not.toContain("seat-secret");
	});
});
