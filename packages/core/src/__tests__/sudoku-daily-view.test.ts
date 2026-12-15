import { describe, expect, it } from "vitest";
import { en } from "../i18n/en";
import { nl } from "../i18n/nl";
import {
	addDays,
	type DailySolve,
	dailyPuzzle,
	EMPTY_HISTORY,
	historyWith,
} from "../sudoku-daily";
import {
	dailyBoardTitle,
	dailyCalendar,
	dailyCard,
	dailyCompletion,
	dailyDayCard,
	dailyShareText,
	dailyStrip,
	dailyTitle,
} from "../sudoku-daily-view";

const EN = { sudoku: en.games.sudoku, locale: "en" };
const NL = { sudoku: nl.games.sudoku, locale: "nl" };
const TODAY = "2026-12-08";

function solve(date: string, over: Partial<DailySolve> = {}): DailySolve {
	return {
		date,
		solvedAt: 1,
		seconds: 401,
		mistakes: 2,
		hints: 0,
		counted: true,
		...over,
	};
}
const history = (solves: DailySolve[]) =>
	historyWith(EMPTY_HISTORY, solves, TODAY);
/** Solved on the four days before today. */
const FOUR = [1, 2, 3, 4].map((days) => solve(addDays(TODAY, -days)));

describe("daily titles", () => {
	it("names the day and its difficulty in both languages", () => {
		expect(dailyTitle(EN, TODAY)).toBe("Tue 8 Dec · Medium");
		expect(dailyTitle(NL, TODAY)).toBe("di 8 dec · Gemiddeld");
		expect(dailyBoardTitle(EN, TODAY)).toBe("Daily puzzle · Tue 8 Dec");
	});
});

describe("daily card", () => {
	it("invites a first visitor, with no best", () => {
		expect(dailyCard(EN, EMPTY_HISTORY, TODAY, null)).toMatchObject({
			title: "Tue 8 Dec · Medium",
			streak: 0,
			streakLabel: "No streak yet",
			bestLabel: null,
			line: en.games.sudoku.daily.first,
			button: "Play",
			action: "play",
		});
	});

	it("says what solving today makes of the streak", () => {
		expect(dailyCard(EN, history(FOUR), TODAY, null)).toMatchObject({
			streakLabel: "4-day streak",
			bestLabel: "Best 4",
			line: "Solve today’s puzzle to make it 5.",
			action: "play",
		});
	});

	it("continues a board in progress", () => {
		expect(dailyCard(NL, history(FOUR), TODAY, 192)).toMatchObject({
			streakLabel: "4 dagen op rij",
			line: "Je bent 3:12 bezig. Maak hem vandaag af voor 5 op rij.",
			button: "Verder · 3:12",
			action: "continue",
		});
	});

	it("shows the result once today is solved", () => {
		expect(
			dailyCard(EN, history([...FOUR, solve(TODAY)]), TODAY, 5),
		).toMatchObject({
			streakLabel: "5-day streak",
			line: "Solved in 6:41. A new puzzle comes at midnight.",
			button: "See result",
			action: "result",
		});
	});

	it("strips the last 7 days with a spoken label each", () => {
		const strip = dailyStrip(EN, history(FOUR), TODAY);
		expect(strip.map((day) => day.day).join(" ")).toBe("2 3 4 5 6 7 8");
		expect(strip.map((day) => day.letter).join("")).toBe("WTFSSMT");
		expect(strip[5].label).toBe("Mon 7 Dec, solved");
		expect(strip[0].label).toBe("Wed 2 Dec, not played");
		expect(strip[6]).toMatchObject({
			today: true,
			label: "today, Tue 8 Dec, not solved yet",
		});
	});
});

describe("archive", () => {
	it("lays 30 days out by weekday with a spoken label each", () => {
		const { range, offset, cells } = dailyCalendar(
			EN,
			history(FOUR),
			TODAY,
			(date) => date === "2026-11-19",
		);
		expect(range).toBe("9 Nov – 8 Dec");
		expect(offset).toBe(0);
		expect(cells).toHaveLength(30);
		expect(cells[10]).toMatchObject({
			status: "progress",
			label: "Thu 19 Nov, Hard, in progress",
		});
		expect(cells[28]).toMatchObject({
			status: "solved",
			label: "Mon 7 Dec, Easy, solved",
		});
		expect(cells[29]).toMatchObject({
			status: "open",
			today: true,
			label: "today, Tue 8 Dec, Medium, not solved yet",
		});
	});

	it("gives every status its line and button", () => {
		const past = "2026-12-03";
		const card = (
			solves: DailySolve[],
			date: string,
			played: number | null = null,
		) => {
			const view = dailyDayCard(EN, history(solves), TODAY, date, played);
			return [view.line, view.button, view.action];
		};
		expect(card([], past)).toEqual(["Not played yet", "Play", "play"]);
		expect(card([], past, 200)).toEqual([
			"In progress · 3:20",
			"Continue · 3:20",
			"continue",
		]);
		expect(card([solve(past)], past)).toEqual([
			"Solved in 6:41",
			"Play again",
			"replay",
		]);
		expect(card([solve(past, { hints: 1 })], past)[0]).toBe(
			"Solved in 6:41 · 1 hint",
		);
		expect(card([solve(past, { hints: 2 })], past)[0]).toBe(
			"Solved in 6:41 · 2 hints",
		);
		const counts = "Today’s puzzle counts toward your streak.";
		expect(card([], TODAY)).toEqual([counts, "Play", "play"]);
		expect(card([], TODAY, 61)).toEqual([
			counts,
			"Continue · 1:01",
			"continue",
		]);
		expect(card([solve(TODAY)], TODAY)).toEqual([
			"Solved in 6:41",
			"See result",
			"result",
		]);
	});
});

describe("completion", () => {
	it("shows the solve, the streak and the share text", () => {
		const view = dailyCompletion(
			EN,
			history([...FOUR, solve(TODAY)]),
			TODAY,
			TODAY,
		);
		expect(view).toMatchObject({
			subtitle: "Tue 8 Dec · Medium",
			stats: [
				{ label: "Time", value: "6:41" },
				{ label: "Mistakes", value: "2" },
				{ label: "Hints", value: "0" },
			],
			streak: { label: "5-day streak", bestLabel: "Best 5", newBest: true },
			shareText:
				"Arcade Club daily Sudoku, Tue 8 Dec\nSolved in 6:41 · 5-day streak",
		});
	});

	it("calls a streak a new best only when it beats an earlier one", () => {
		const newBest = (solves: DailySolve[]) =>
			dailyCompletion(EN, history(solves), TODAY, TODAY)?.streak?.newBest;
		expect(newBest([solve(TODAY)])).toBe(false);
		const longer = [1, 2, 3].map((days) => solve(addDays("2026-11-20", days)));
		expect(newBest([...longer, solve(TODAY)])).toBe(false);
	});

	it("says a past day's solve leaves the streak alone", () => {
		const date = "2026-12-03";
		const view = dailyCompletion(
			EN,
			history([...FOUR, solve(date, { counted: false })]),
			TODAY,
			date,
		);
		expect(view).toMatchObject({
			subtitle: "Thu 3 Dec · Hard · from the archive",
			streak: null,
			staysLabel: "Your streak stays at 4 days",
		});
		expect(view?.shareText).toContain("from the archive");
	});

	it("has none for a day that is not solved", () => {
		expect(dailyCompletion(EN, EMPTY_HISTORY, TODAY, TODAY)).toBeNull();
	});
});

describe("share text", () => {
	const shared = { date: TODAY, seconds: 401, hints: 0, streak: 5 };

	it("says with hints only after a hint", () => {
		expect(dailyShareText(EN, shared)).not.toContain("hints");
		expect(dailyShareText(EN, { ...shared, hints: 1 })).toBe(
			"Arcade Club daily Sudoku, Tue 8 Dec\nSolved in 6:41 · 5-day streak\nwith hints",
		);
		expect(dailyShareText(NL, { ...shared, hints: 2, streak: 1 })).toBe(
			"Arcade Club dagsudoku, di 8 dec\nOpgelost in 6:41 · 1 dag op rij\nmet hints",
		);
	});

	it("holds no digit beyond the date, the time and the streak", () => {
		const text = dailyShareText(EN, { ...shared, hints: 1 });
		expect(text.match(/\d+/g)).toEqual(["8", "6", "41", "5"]);
		const givens = dailyPuzzle(TODAY)?.givens ?? "";
		for (let row = 0; row < 9; row += 1) {
			expect(text).not.toContain(givens.slice(row * 9, row * 9 + 9));
		}
	});
});
