import {
	createWordLinkAttempt,
	getDailyPuzzleId,
	getWordLinkDailyRng,
} from "@arcadeclub/core/word-links";
import {
	getWordLinkPuzzleById,
	WORD_LINK_PUZZLES,
} from "@arcadeclub/core/word-links-puzzles";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	loadWordLinkAttempt,
	recordDailyResult,
	saveWordLinkAttempt,
} from "../word-links-local";

// Pick an hour when the old UTC and new local rotations agree worldwide.
const today = new Date(2026, 6, 4, 12);
today.setHours(today.getTimezoneOffset() < 0 ? 15 : 9);
const yesterday = new Date(2026, 6, 3, 12);
const puzzle = getWordLinkPuzzleById(
	getDailyPuzzleId(WORD_LINK_PUZZLES, today),
);
if (!puzzle) throw new Error("Missing daily puzzle");
const attempt = createWordLinkAttempt(puzzle, +today);
const yesterdayNumber = Date.UTC(2026, 6, 3) / 86400000;
beforeEach(() => {
	const items = new Map<string, string>();
	vi.stubGlobal("window", {
		localStorage: {
			getItem: (k: string) => items.get(k),
			setItem: (k: string, v: string) => items.set(k, v),
		},
	});
	vi.useFakeTimers().setSystemTime(today);
	window.localStorage.setItem(
		"arcade-club.word-links.streak",
		JSON.stringify({ current: 3, best: 5, lastWonDay: yesterdayNumber }),
	);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it.each([0, 6])("rotates only at local midnight in month %i", (month) => {
	const board = (date: Date) => [
		getDailyPuzzleId(WORD_LINK_PUZZLES, date),
		getWordLinkDailyRng(puzzle.id, date)(),
	];
	const midnight = board(new Date(2026, month, 4));
	const previous = board(new Date(2026, month, 3, 23, 59));
	expect(midnight[0]).not.toBe(previous[0]);
	expect(midnight[1]).not.toBe(previous[1]);
	expect(board(new Date(2026, month, 4, 23, 59))).toEqual(midnight);
});

it.each([true, false])(
	"ignores yesterday's late result (%s) before and after today's win",
	(won) => {
		saveWordLinkAttempt(attempt, today);
		expect(recordDailyResult(won, yesterday).current).toBe(3);
		expect(recordDailyResult(true, today).current).toBe(4);
		expect(recordDailyResult(won, yesterday).current).toBe(4);
		expect(recordDailyResult(true, today).current).toBe(4);
	},
);

it("resumes legacy daily progress only for its day, separate from practice", () => {
	const saved = { ...attempt, mistakes: 1 };
	window.localStorage.setItem(
		"arcade-club.word-links.attempts",
		JSON.stringify({ [puzzle.id]: saved }),
	);
	expect(loadWordLinkAttempt(puzzle.id, today)).toEqual(saved);
	expect(loadWordLinkAttempt(puzzle.id)).toBeUndefined();
	saveWordLinkAttempt(attempt);
	saveWordLinkAttempt({ ...saved, status: "won" }, today);
	expect(loadWordLinkAttempt(puzzle.id)).toEqual(attempt);
	const repeat = new Date(2026, 6, 4 + WORD_LINK_PUZZLES.length, 12);
	expect(loadWordLinkAttempt(puzzle.id, repeat)).toBeUndefined();
});

it("keeps the new board when an older tab saves a late loss", () => {
	saveWordLinkAttempt(attempt, today);
	saveWordLinkAttempt(
		{ ...attempt, status: "lost", startedAt: +yesterday },
		yesterday,
	);
	expect(loadWordLinkAttempt(attempt.puzzleId, today)).toMatchObject(attempt);
});
it("counts a loss only once and keeps the best streak", () => {
	expect(recordDailyResult(false, today)).toMatchObject({
		current: 0,
		best: 5,
	});
	expect(recordDailyResult(true, today)).toMatchObject({ current: 0, best: 5 });
});

it.each([0, 23])("uses a legacy win's local finish date at hour %i", (hour) => {
	const finishedAt = +new Date(2026, 6, 3, hour, 30);
	const lastWonDay = Math.floor(finishedAt / 86_400_000);
	const puzzleId = WORD_LINK_PUZZLES[lastWonDay % WORD_LINK_PUZZLES.length].id;
	window.localStorage.setItem(
		"arcade-club.word-links.streak",
		JSON.stringify({ current: 3, best: 5, lastWonDay }),
	);
	window.localStorage.setItem(
		"arcade-club.word-links.attempts",
		JSON.stringify({
			[puzzleId]: {
				...attempt,
				puzzleId,
				status: "won",
				startedAt: finishedAt - 1000,
				finishedAt,
			},
		}),
	);
	vi.setSystemTime(finishedAt);
	expect(recordDailyResult(false, new Date(finishedAt)).current).toBe(3);
	vi.setSystemTime(today);
	expect(recordDailyResult(true, today)).toMatchObject({
		current: 4,
		best: 5,
		lastPlayedDay: yesterdayNumber + 1,
	});
	expect(recordDailyResult(true, today).current).toBe(4);
});

it("does not rewind credit when the matching legacy save is missing", () => {
	window.localStorage.setItem(
		"arcade-club.word-links.streak",
		JSON.stringify({ current: 3, best: 5, lastWonDay: yesterdayNumber + 2 }),
	);
	expect(recordDailyResult(false, today).current).toBe(3);
	expect(recordDailyResult(true, today).current).toBe(3);
});

it.each([new Date(2026, 2, 29, 0, 30), new Date(2026, 9, 25, 0, 30)])(
	"keeps a board playable across a clock change on %s",
	(opened) => {
		window.localStorage.setItem(
			"arcade-club.word-links.streak",
			JSON.stringify({ current: 0, best: 0 }),
		);
		vi.setSystemTime(opened);
		saveWordLinkAttempt(attempt, opened);
		const evening = new Date(opened);
		evening.setHours(23, 30);
		vi.setSystemTime(evening);
		expect(loadWordLinkAttempt(attempt.puzzleId, evening)).toMatchObject(
			attempt,
		);
		expect(recordDailyResult(true, opened).current).toBe(1);
		const next = new Date(evening);
		next.setDate(next.getDate() + 1);
		next.setHours(0, 0);
		vi.setSystemTime(next);
		expect(recordDailyResult(false, opened).current).toBe(1);
		expect(recordDailyResult(true, next).current).toBe(2);
	},
);
