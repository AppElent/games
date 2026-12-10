import { describe, expect, it } from "vitest";
import { digitsFromString } from "../puzzle";
import { countSolutions } from "../sudoku";
import {
	addDays,
	dailyDifficulty,
	dailyPuzzle,
	futureDailies,
	utcDailyDate,
} from "../sudoku-daily";
import { gradeDaily } from "../sudoku-daily-generate";
import { DAILY_STOCK, DAILY_STOCK_FROM } from "../sudoku-daily-stock";

/** Below this, CI fails; the stock cron warns from 90 days on. */
const MIN_FUTURE_DAILIES = 14;

const dates = DAILY_STOCK.map((_, index) => addDays(DAILY_STOCK_FROM, index));

/** Solving and grading the whole stock takes seconds, more on a busy machine. */
const WHOLE_STOCK_MS = 60_000;

describe("daily stock", () => {
	it("holds a puzzle with one solution for every date", {
		timeout: WHOLE_STOCK_MS,
	}, () => {
		const wrong = dates.filter((date) => {
			const givens = dailyPuzzle(date)?.givens ?? "";
			return (
				!/^\d{81}$/.test(givens) ||
				countSolutions(digitsFromString(givens), 2) !== 1
			);
		});
		expect(wrong).toEqual([]);
	});

	it("holds a puzzle of its weekday's difficulty for every date", {
		timeout: WHOLE_STOCK_MS,
	}, () => {
		const wrong = dates.filter(
			(date) =>
				gradeDaily(dailyPuzzle(date)?.givens ?? "") !== dailyDifficulty(date),
		);
		expect(wrong).toEqual([]);
	});

	it("never repeats a puzzle", () => {
		expect(new Set(DAILY_STOCK).size).toBe(DAILY_STOCK.length);
	});

	it(`has at least ${MIN_FUTURE_DAILIES} dailies to come (pnpm sudoku:dailies)`, () => {
		expect(futureDailies(utcDailyDate(Date.now()))).toBeGreaterThanOrEqual(
			MIN_FUTURE_DAILIES,
		);
	});
});
