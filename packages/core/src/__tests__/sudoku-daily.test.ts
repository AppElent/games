import { afterEach, describe, expect, it, vi } from "vitest";
import { digitsFromString } from "../puzzle";
import { isGridSolved } from "../sudoku";
import { applyAction, createBoardState, createHistory } from "../sudoku-board";
import {
	addDays,
	addSolves,
	archiveDates,
	type DailySolve,
	dailyDifficulty,
	dailyPuzzle,
	dailySolution,
	EMPTY_HISTORY,
	futureDailies,
	guestHistory,
	guestSolves,
	historyWith,
	isDailyDate,
	isDailyOffered,
	lastStockedDate,
	localDailyDate,
	newMistakes,
	parseGuestDays,
	solveGuestDay,
	startGuestDay,
	weekdayOf,
	withoutSentDays,
} from "../sudoku-daily";
import { gradeDaily } from "../sudoku-daily-generate";
import { DAILY_STOCK_FROM } from "../sudoku-daily-stock";

const TODAY = "2026-12-08";

function solve(date: string, over: Partial<DailySolve> = {}): DailySolve {
	return {
		date,
		solvedAt: Date.parse(`${date}T12:00:00Z`),
		seconds: 401,
		mistakes: 0,
		hints: 0,
		counted: true,
		...over,
	};
}

const run = (from: string, length: number) =>
	Array.from({ length }, (_, index) => solve(addDays(from, index)));

describe("dates", () => {
	it("accepts real dates only", () => {
		expect(isDailyDate("2028-02-29")).toBe(true);
		for (const text of ["2026-02-29", "2026-13-01", "2026-1-1", "today", ""]) {
			expect(isDailyDate(text), text).toBe(false);
		}
	});

	it("gives each weekday its difficulty", () => {
		// 2026-12-07 is a Monday.
		const week = Array.from({ length: 7 }, (_, index) =>
			addDays("2026-12-07", index),
		);
		expect(week.map(weekdayOf)).toEqual([0, 1, 2, 3, 4, 5, 6]);
		expect(week.map(dailyDifficulty)).toEqual([
			"easy",
			"medium",
			"medium",
			"hard",
			"hard",
			"expert",
			"expert",
		]);
	});

	describe("the local day", () => {
		afterEach(() => {
			vi.unstubAllEnvs();
		});

		it.each([
			["Europe/Amsterdam", "2026-12-08T22:59:59Z", "2026-12-08"],
			["Europe/Amsterdam", "2026-12-08T23:00:00Z", "2026-12-09"],
			["America/Los_Angeles", "2026-12-09T07:59:59Z", "2026-12-08"],
			["America/Los_Angeles", "2026-12-09T08:00:00Z", "2026-12-09"],
			["Pacific/Kiritimati", "2026-12-08T10:00:00Z", "2026-12-09"],
		])("turns at midnight in %s (%s)", (zone, instant, date) => {
			vi.stubEnv("TZ", zone);
			expect(localDailyDate(new Date(instant))).toBe(date);
		});

		// Amsterdam skips 02:00–03:00 on 2027-03-28 (a 23-hour day) and repeats
		// it on 2027-10-31 (a 25-hour day).
		it.each([
			["2027-03-27T22:59:59Z", "2027-03-27"],
			["2027-03-27T23:00:00Z", "2027-03-28"],
			["2027-03-28T21:59:59Z", "2027-03-28"],
			["2027-03-28T22:00:00Z", "2027-03-29"],
			["2027-10-30T21:59:59Z", "2027-10-30"],
			["2027-10-30T22:00:00Z", "2027-10-31"],
			["2027-10-31T22:59:59Z", "2027-10-31"],
			["2027-10-31T23:00:00Z", "2027-11-01"],
		])("follows a clock change (%s)", (instant, date) => {
			vi.stubEnv("TZ", "Europe/Amsterdam");
			expect(localDailyDate(new Date(instant))).toBe(date);
		});

		it.each([
			["spring", "2027-03-27T12:00:00Z", 23],
			["autumn", "2027-10-30T12:00:00Z", 25],
		])("keeps a streak over the %s clock change", (_, start, hours) => {
			vi.stubEnv("TZ", "Europe/Amsterdam");
			const first = Date.parse(start);
			const solvedOn = [first, first + hours * 3_600_000].map((time) =>
				localDailyDate(new Date(time)),
			);
			const days = solvedOn.reduce(
				(all, date) => solveGuestDay(all, solve(date)),
				{},
			);
			expect(guestHistory(days, solvedOn[1]).current).toBe(2);
		});
	});
});

describe("the stock", () => {
	it("has no daily outside its dates", () => {
		expect(dailyPuzzle(DAILY_STOCK_FROM)?.date).toBe(DAILY_STOCK_FROM);
		expect(dailyPuzzle(addDays(DAILY_STOCK_FROM, -1))).toBeNull();
		expect(dailyPuzzle(lastStockedDate())).not.toBeNull();
		expect(dailyPuzzle(addDays(lastStockedDate(), 1))).toBeNull();
		expect(dailyPuzzle("nonsense")).toBeNull();
	});

	it("counts the dailies after today", () => {
		expect(futureDailies(addDays(lastStockedDate(), -90))).toBe(90);
		expect(futureDailies(lastStockedDate())).toBe(0);
		expect(futureDailies(addDays(lastStockedDate(), 5))).toBe(0);
	});

	it("lists the last 30 days, oldest first", () => {
		const dates = archiveDates(TODAY);
		expect(dates).toHaveLength(30);
		expect(dates[0]).toBe("2026-11-09");
		expect(dates.at(-1)).toBe(TODAY);
	});

	it("offers every date an archive anywhere on earth shows, and no other", () => {
		for (const today of [-1, 0, 1].map((days) => addDays(TODAY, days))) {
			for (const date of archiveDates(today)) {
				expect(isDailyOffered(date, TODAY), date).toBe(true);
			}
		}
		expect(isDailyOffered(addDays(TODAY, 2), TODAY)).toBe(false);
		expect(isDailyOffered(addDays(TODAY, -31), TODAY)).toBe(false);
	});

	it("solves a daily", () => {
		const solution = dailySolution(dailyPuzzle(TODAY)?.givens ?? "");
		expect(solution && isGridSolved(solution)).toBe(true);
	});

	it("grades no puzzle that has the wrong clue count or two solutions", () => {
		expect(gradeDaily("0".repeat(81))).toBeNull();
		const givens = dailyPuzzle("2026-12-07")?.givens ?? "";
		expect(gradeDaily(givens)).toBe("easy");
		// An easy grid with clues blanked until it has more than one solution.
		expect(gradeDaily(givens.slice(0, 45) + "0".repeat(36))).toBeNull();
	});
});

describe("mistakes", () => {
	const givens = digitsFromString(dailyPuzzle(TODAY)?.givens ?? "");
	const solution = dailySolution(givens.join("")) ?? [];
	const cell = givens.indexOf(0);
	const wrong = (solution[cell] % 9) + 1;
	const place = (
		digit: number,
		from = createHistory(createBoardState(givens)),
	) => applyAction(from, { type: "setDigit", cell, digit });

	it("counts a placed digit that differs from the solution", () => {
		const start = createBoardState(givens);
		expect(newMistakes(start, place(wrong).current, solution)).toBe(1);
		expect(newMistakes(start, place(solution[cell]).current, solution)).toBe(0);
	});

	it("does not count taking the wrong digit away, or a later right one", () => {
		const bad = place(wrong);
		expect(newMistakes(bad.current, place(wrong, bad).current, solution)).toBe(
			0,
		);
		const other = givens.indexOf(0, cell + 1);
		const next = applyAction(bad, {
			type: "setDigit",
			cell: other,
			digit: solution[other],
		});
		expect(newMistakes(bad.current, next.current, solution)).toBe(0);
	});
});

describe("streaks", () => {
	it("adds 1 for today's solve", () => {
		const before = historyWith(EMPTY_HISTORY, run("2026-12-04", 4), TODAY);
		expect(before.current).toBe(4);
		const after = historyWith(before, [solve(TODAY)], TODAY);
		expect(after).toMatchObject({ current: 5, best: 5, bestBefore: 4 });
	});

	it("resets after a missed day and keeps the best", () => {
		const days = [...run("2026-11-20", 6), solve("2026-12-06")];
		const history = historyWith(EMPTY_HISTORY, days, TODAY);
		expect(history).toMatchObject({ current: 0, best: 6 });
		const restarted = historyWith(history, [solve(TODAY)], TODAY);
		expect(restarted).toMatchObject({ current: 1, best: 6, bestBefore: 6 });
	});

	it("is not changed by an archive solve, even of the day in the gap", () => {
		const history = historyWith(
			EMPTY_HISTORY,
			[solve("2026-12-05"), solve("2026-12-07")],
			TODAY,
		);
		const after = historyWith(
			history,
			[solve("2026-12-06", { counted: false })],
			TODAY,
		);
		expect(after).toMatchObject({ current: 1, best: 1 });
		expect(after.days).toHaveLength(3);
	});

	it("is not changed by a replay", () => {
		const first = historyWith(EMPTY_HISTORY, [solve(TODAY)], TODAY);
		const replayed = historyWith(
			first,
			[solve(TODAY, { seconds: 5, hints: 3 })],
			TODAY,
		);
		expect(replayed).toEqual(first);
	});

	it("joins two runs when the day between them arrives late", () => {
		const days = addSolves([], [solve("2026-12-06"), solve(TODAY)]);
		expect(days.map((day) => day.streak)).toEqual([1, 1]);
		const joined = addSolves(days, [solve("2026-12-07")]);
		expect(joined.map((day) => day.streak)).toEqual([1, 2, 3]);
	});

	it("keeps the streaks of a list that starts mid-run", () => {
		const base = {
			days: [{ ...solve("2026-12-07"), streak: 41 }],
			current: 41,
			best: 50,
			bestBefore: 50,
		};
		expect(historyWith(base, [solve(TODAY)], TODAY)).toMatchObject({
			current: 42,
			best: 50,
		});
	});

	// A phone keeps every daily it solved; its account answers the last 30 days.
	it("keeps a streak longer than the history, with older solves on top", () => {
		const all = addSolves([], run(addDays(TODAY, -44), 45));
		const base = {
			days: all.slice(-30),
			current: 45,
			best: 45,
			bestBefore: 44,
		};
		for (const held of [
			run(addDays(TODAY, -30), 31),
			run(addDays(TODAY, -44), 45),
			[solve(addDays(TODAY, -35))],
		]) {
			expect(historyWith(base, held, TODAY)).toMatchObject({
				current: 45,
				best: 45,
				bestBefore: 44,
			});
		}
		const tomorrow = addDays(TODAY, 1);
		const next = [solve(addDays(TODAY, -30)), solve(tomorrow)];
		expect(historyWith(base, next, tomorrow).current).toBe(46);
	});

	it("lets a solve on the day itself replace one that did not count", () => {
		const archived = addSolves([], [solve(TODAY, { counted: false })]);
		expect(archived[0].streak).toBeUndefined();
		expect(addSolves(archived, [solve(TODAY)])[0]).toMatchObject({
			counted: true,
			streak: 1,
		});
	});
});

describe("guest days", () => {
	it("starts and solves a day, and a replay keeps the first solve", () => {
		const started = startGuestDay({}, TODAY, "save-1");
		expect(started[TODAY]).toEqual({ counted: false, saveId: "save-1" });
		expect(guestSolves(started)).toEqual([]);
		const solved = solveGuestDay(started, solve(TODAY));
		expect(solved[TODAY]).toMatchObject({ counted: true, saveId: "save-1" });
		const again = solveGuestDay(solved, solve(TODAY, { seconds: 1 }));
		expect(again).toBe(solved);
	});

	it("keeps what was started or solved while the days moved", () => {
		const sent = startGuestDay(
			solveGuestDay({}, solve("2026-12-06")),
			"2026-12-07",
			"save-7",
		);
		expect(withoutSentDays(sent, { ...sent })).toEqual({});
		const meanwhile = startGuestDay(
			solveGuestDay(sent, solve("2026-12-07")),
			TODAY,
			"save-8",
		);
		expect(Object.keys(withoutSentDays(meanwhile, sent))).toEqual([
			"2026-12-07",
			TODAY,
		]);
	});

	it("sends at most the last 400 solved days", () => {
		const days = run("2026-11-01", 420).reduce(solveGuestDay, {});
		const solves = guestSolves(days);
		expect(solves).toHaveLength(400);
		expect(solves.at(-1)?.date).toBe(addDays("2026-11-01", 419));
	});

	it("reads stored days and drops what is not one", () => {
		expect(parseGuestDays(null)).toEqual({});
		expect(parseGuestDays("text")).toEqual({});
		expect(
			parseGuestDays({
				[TODAY]: {
					solvedAt: 1,
					seconds: 2,
					mistakes: 3,
					hints: 4,
					counted: true,
				},
				"2026-12-07": { saveId: "a", counted: true },
				"2026-12-06": { solvedAt: 1, seconds: "x", counted: 1 },
				"2026-12-05": {},
				"2026-99-99": { saveId: "a" },
				"2026-12-04": null,
			}),
		).toEqual({
			[TODAY]: {
				solvedAt: 1,
				seconds: 2,
				mistakes: 3,
				hints: 4,
				counted: true,
			},
			"2026-12-07": { saveId: "a", counted: false },
			"2026-12-06": {
				solvedAt: 1,
				seconds: 0,
				mistakes: 0,
				hints: 0,
				counted: false,
			},
		});
	});
});
