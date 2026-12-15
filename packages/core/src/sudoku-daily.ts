/**
 * The daily Sudoku: one Classic puzzle per local calendar date, the same for
 * everyone, with a streak and an archive of the last 30 days.
 *
 * A daily is named by its date, `YYYY-MM-DD`. Its givens come from the stock
 * (`sudoku-daily-stock.ts`, written by `pnpm sudoku:dailies`), so web, phone
 * and Convex agree without asking each other, and the phone plays offline.
 *
 * A streak counts consecutive dates whose own daily was solved on that date.
 * A solve on another date (`counted: false`) and a replay never change it.
 * An account keeps its days in Convex (`sudokuDailyResults`), a guest on the
 * device; both follow the rules here.
 */
import type { PuzzleDifficulty } from "./puzzle";
import { digitsFromString } from "./puzzle";
import { type SudokuGrid, solveSudoku } from "./sudoku";
import type { SudokuBoardState } from "./sudoku-board";
import { DAILY_STOCK, DAILY_STOCK_FROM } from "./sudoku-daily-stock";

/** The archive: today and the 29 days before it. */
export const DAILY_ARCHIVE_DAYS = 30;
/** The most guest days one sign-in moves into an account. */
export const MAX_GUEST_DAYS = 400;

const DAY_MS = 86_400_000;

function utcTime(date: string) {
	return Date.parse(`${date}T00:00:00.000Z`);
}

function toDate(time: number) {
	return new Date(time).toISOString().slice(0, 10);
}

/** Whether `text` names a real calendar date as `YYYY-MM-DD`. */
export function isDailyDate(text: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
	const time = utcTime(text);
	return !Number.isNaN(time) && toDate(time) === text;
}

/**
 * The player's calendar date at `now`, in the device's own time zone. Reads
 * the local calendar fields, never an offset, so a clock change cannot move it.
 */
export function localDailyDate(now: Date = new Date()) {
	const pad = (value: number, length = 2) =>
		String(value).padStart(length, "0");
	return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The UTC date at `now`: what the server holds a client's local date against. */
export function utcDailyDate(now: number) {
	return toDate(now);
}

/** `date` moved by whole calendar days; every UTC day is 24 hours long. */
export function addDays(date: string, days: number) {
	return toDate(utcTime(date) + days * DAY_MS);
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayOf(date: string) {
	return (new Date(utcTime(date)).getUTCDay() + 6) % 7;
}

const DIFFICULTY_BY_WEEKDAY: readonly PuzzleDifficulty[] = [
	"easy",
	"medium",
	"medium",
	"hard",
	"hard",
	"expert",
	"expert",
];

export function dailyDifficulty(date: string): PuzzleDifficulty {
	return DIFFICULTY_BY_WEEKDAY[weekdayOf(date)];
}

function stockIndex(date: string) {
	return Math.round((utcTime(date) - utcTime(DAILY_STOCK_FROM)) / DAY_MS);
}

export type DailyPuzzle = {
	date: string;
	difficulty: PuzzleDifficulty;
	/** 81 digits, "0" = empty. */
	givens: string;
};

/** The daily of `date`, or null when the stock does not hold that date. */
export function dailyPuzzle(date: string): DailyPuzzle | null {
	const givens = isDailyDate(date) ? DAILY_STOCK[stockIndex(date)] : undefined;
	return givens ? { date, difficulty: dailyDifficulty(date), givens } : null;
}

/** The last date the stock holds. */
export function lastStockedDate() {
	return addDays(DAILY_STOCK_FROM, DAILY_STOCK.length - 1);
}

/** How many dailies the stock holds after `today`. */
export function futureDailies(today: string) {
	return Math.max(0, DAILY_STOCK.length - 1 - stockIndex(today));
}

/** The last 30 dates up to and including `today` that the stock holds, oldest first. */
export function archiveDates(today: string) {
	return Array.from({ length: DAILY_ARCHIVE_DAYS }, (_, index) =>
		addDays(today, index + 1 - DAILY_ARCHIVE_DAYS),
	).filter((date) => dailyPuzzle(date) !== null);
}

/**
 * Whether the server offers `date` at UTC date `serverDate`: in the stock, not
 * later than the earliest time zone's today, and not older than the archive
 * of a player whose today is still yesterday.
 */
export function isDailyOffered(date: string, serverDate: string) {
	return (
		dailyPuzzle(date) !== null &&
		date <= addDays(serverDate, 1) &&
		date >= addDays(serverDate, -DAILY_ARCHIVE_DAYS)
	);
}

let lastSolved: { givens: string; solution: SudokuGrid | null } | null = null;

/** The solution of a daily's givens, kept for the puzzle in play. */
export function dailySolution(givens: string) {
	if (lastSolved?.givens !== givens) {
		lastSolved = { givens, solution: solveSudoku(digitsFromString(givens)) };
	}
	return lastSolved.solution;
}

/** How many cells `next` filled with a digit that differs from the solution. */
export function newMistakes(
	before: SudokuBoardState,
	next: SudokuBoardState,
	solution: SudokuGrid,
) {
	return next.digits.filter(
		(digit, cell) =>
			digit !== 0 && digit !== before.digits[cell] && digit !== solution[cell],
	).length;
}

/** One day of a player's dailies: started, or solved when it has `solvedAt`. */
export type DailyDay = {
	date: string;
	/** When the first solve was recorded; a replay never changes it. */
	solvedAt?: number;
	/** Time, mistakes and hints of the first solve. */
	seconds?: number;
	mistakes?: number;
	hints?: number;
	/** The first solve happened on `date` itself, so it builds the streak. */
	counted: boolean;
	/** On counted days only: the streak reached on this date. */
	streak?: number;
};

export type DailySolve = {
	date: string;
	solvedAt: number;
	seconds: number;
	mistakes: number;
	hints: number;
	counted: boolean;
};

/** What the screens read: an account's and a guest's dailies look the same. */
export type DailyHistory = {
	days: readonly DailyDay[];
	/** The streak through today, or through yesterday while today is open. */
	current: number;
	best: number;
	/** The best streak without today's solve, for the "New best" mark. */
	bestBefore: number;
};

export const EMPTY_HISTORY: DailyHistory = {
	days: [],
	current: 0,
	best: 0,
	bestBefore: 0,
};

/**
 * Whether `incoming` replaces what is known of its date: the first solve
 * stands, except that a solve on the day itself beats one that did not count.
 */
export function takesSolve(
	known: Pick<DailyDay, "solvedAt" | "counted"> | null | undefined,
	incoming: Pick<DailySolve, "counted">,
) {
	return known?.solvedAt === undefined || (!known.counted && incoming.counted);
}

/**
 * `days` with `solves` added, oldest first. Streaks are recomputed from the
 * earliest changed date forward. A known streak never gets shorter: added
 * solves can only lengthen a run, and an account's history starts mid-run, so
 * counting from an older solve would lose the days it does not hold.
 */
export function addSolves(
	days: readonly DailyDay[],
	solves: readonly DailySolve[],
): DailyDay[] {
	const byDate = new Map(days.map((day) => [day.date, { ...day }]));
	let from: string | null = null;
	for (const solve of solves) {
		if (!takesSolve(byDate.get(solve.date), solve)) continue;
		byDate.set(solve.date, { ...solve });
		if (from === null || solve.date < from) from = solve.date;
	}
	const sorted = [...byDate.values()].sort((a, b) =>
		a.date < b.date ? -1 : 1,
	);
	for (const day of sorted) {
		if (from === null || day.date < from || !day.counted) continue;
		const reached = streakAfter(byDate.get(addDays(day.date, -1)));
		day.streak = Math.max(day.streak ?? 0, reached);
	}
	return sorted;
}

/** The streak a counted day reaches, given the day before it. */
export function streakAfter(
	previous: Pick<DailyDay, "counted" | "streak"> | null | undefined,
) {
	return (previous?.counted ? (previous.streak ?? 0) : 0) + 1;
}

/** Today's streak, else yesterday's, else 0. */
export function currentStreak(days: readonly DailyDay[], today: string) {
	const on = (date: string) => days.find((day) => day.date === date)?.streak;
	return on(today) ?? on(addDays(today, -1)) ?? 0;
}

function bestOf(days: readonly DailyDay[]) {
	return days.reduce((best, day) => Math.max(best, day.streak ?? 0), 0);
}

/**
 * `base` with solves it does not hold yet: a guest's days on an empty base,
 * or a phone's solves still to be sent on top of the account's history.
 */
export function historyWith(
	base: DailyHistory,
	solves: readonly DailySolve[],
	today: string,
): DailyHistory {
	const days = addSolves(base.days, solves);
	return {
		days,
		current: currentStreak(days, today),
		best: Math.max(base.best, bestOf(days)),
		bestBefore: Math.max(
			base.bestBefore,
			bestOf(days.filter((day) => day.date !== today)),
		),
	};
}

/**
 * A guest's days as the device stores them, by date. `saveId` names the board
 * in play: the phone's save, or the browser's Convex session.
 */
export type GuestDay = Omit<DailyDay, "date" | "streak"> & { saveId?: string };
export type GuestDays = Readonly<Record<string, GuestDay>>;

/** A time or a count as it may be stored: finite and not negative. */
export function isCount(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** Device storage is outside input: keeps the days that read as days. */
export function parseGuestDays(value: unknown): GuestDays {
	if (typeof value !== "object" || value === null) return {};
	const days: Record<string, GuestDay> = {};
	for (const [date, stored] of Object.entries(value)) {
		if (!isDailyDate(date) || typeof stored !== "object" || !stored) continue;
		const day = stored as Record<string, unknown>;
		const solved = isCount(day.solvedAt);
		const saveId = typeof day.saveId === "string" ? day.saveId : undefined;
		if (!solved && !saveId) continue;
		days[date] = {
			counted: solved && day.counted === true,
			...(solved && {
				solvedAt: day.solvedAt as number,
				seconds: isCount(day.seconds) ? day.seconds : 0,
				mistakes: isCount(day.mistakes) ? day.mistakes : 0,
				hints: isCount(day.hints) ? day.hints : 0,
			}),
			...(saveId && { saveId }),
		};
	}
	return days;
}

/** The board a guest plays for `date`; a solved day keeps its solve. */
export function startGuestDay(
	days: GuestDays,
	date: string,
	saveId: string,
): GuestDays {
	return { ...days, [date]: { ...(days[date] ?? { counted: false }), saveId } };
}

/** Records a guest's first solve of a date; a later one changes nothing. */
export function solveGuestDay(days: GuestDays, solve: DailySolve): GuestDays {
	const known = days[solve.date];
	if (!takesSolve(known, solve)) return days;
	const { date, ...result } = solve;
	return {
		...days,
		[date]: { ...result, ...(known?.saveId && { saveId: known.saveId }) },
	};
}

/**
 * What is left after `sent` moved to an account: a day started or solved while
 * the move was under way stays for the next one.
 */
export function withoutSentDays(days: GuestDays, sent: GuestDays): GuestDays {
	return Object.fromEntries(
		Object.entries(days).filter(
			([date, day]) =>
				day.solvedAt !== sent[date]?.solvedAt ||
				day.saveId !== sent[date]?.saveId,
		),
	);
}

/** A guest's solved days, oldest first; the last 400 at most. */
export function guestSolves(days: GuestDays): DailySolve[] {
	return Object.entries(days)
		.flatMap(([date, day]) =>
			day.solvedAt === undefined
				? []
				: [
						{
							date,
							solvedAt: day.solvedAt,
							seconds: day.seconds ?? 0,
							mistakes: day.mistakes ?? 0,
							hints: day.hints ?? 0,
							counted: day.counted,
						},
					],
		)
		.sort((a, b) => (a.date < b.date ? -1 : 1))
		.slice(-MAX_GUEST_DAYS);
}

export function guestHistory(days: GuestDays, today: string): DailyHistory {
	return historyWith(EMPTY_HISTORY, guestSolves(days), today);
}
