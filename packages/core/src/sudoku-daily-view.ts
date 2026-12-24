/**
 * What the daily card, the completion and the archive say, shared by web and
 * phone so both show the same words for the same day.
 */
import { formatElapsed } from "./elapsed";
import type { Messages } from "./i18n/en";
import { fmt, plural } from "./i18n/format";
import {
	addDays,
	archiveDates,
	type DailyDay,
	type DailyHistory,
	dailyDifficulty,
	weekdayOf,
} from "./sudoku-daily";

type SudokuCopy = Messages["games"]["sudoku"];
/** The catalog's Sudoku group and the locale its plural forms follow. */
export type DailyCopy = { sudoku: SudokuCopy; locale: string };
/** Enough for a date, which has no plural forms. */
type DateCopy = Pick<DailyCopy, "sudoku">;

/** "8 Dec" */
function dayAndMonth({ sudoku }: DateCopy, date: string) {
	const month = sudoku.daily.months[Number(date.slice(5, 7)) - 1];
	return `${Number(date.slice(8))} ${month}`;
}

/** "Tue 8 Dec" */
export function dailyDateLabel(copy: DateCopy, date: string) {
	return `${copy.sudoku.daily.weekdays[weekdayOf(date)]} ${dayAndMonth(copy, date)}`;
}

/** "Tue 8 Dec · Medium" */
export function dailyTitle(copy: DailyCopy, date: string) {
	return `${dailyDateLabel(copy, date)} · ${copy.sudoku.difficulty[dailyDifficulty(date)]}`;
}

/** "Daily puzzle · Tue 8 Dec": what a daily's board is called in a list. */
export function dailyBoardTitle(copy: DateCopy, date: string) {
	return `${copy.sudoku.daily.navTitle} · ${dailyDateLabel(copy, date)}`;
}

function streakText({ sudoku, locale }: DailyCopy, streak: number) {
	return plural(locale, streak, sudoku.daily.streak);
}

function dayOf(history: DailyHistory, date: string): DailyDay | undefined {
	return history.days.find((day) => day.date === date);
}

function isSolved(day: DailyDay | undefined) {
	return day?.solvedAt !== undefined;
}

export type DailyStripDay = {
	date: string;
	/** "8", the day of the month. */
	day: string;
	/** "T", the weekday. */
	letter: string;
	solved: boolean;
	today: boolean;
	label: string;
};

/** The last 7 days, oldest first. */
export function dailyStrip(
	copy: DailyCopy,
	history: DailyHistory,
	today: string,
): DailyStripDay[] {
	const { a11y, weekdayLetters } = copy.sudoku.daily;
	return Array.from({ length: 7 }, (_, index) => {
		const date = addDays(today, index - 6);
		const solved = isSolved(dayOf(history, date));
		const isToday = date === today;
		const status = solved
			? a11y.solved
			: isToday
				? a11y.notSolvedYet
				: a11y.notPlayed;
		return {
			date,
			day: String(Number(date.slice(8))),
			letter: weekdayLetters[weekdayOf(date)],
			solved,
			today: isToday,
			label: [
				...(isToday ? [a11y.today] : []),
				dailyDateLabel(copy, date),
				status,
			].join(", "),
		};
	});
}

export type DailyCardView = {
	title: string;
	streak: number;
	streakLabel: string;
	/** Null while there is no best to show. */
	bestLabel: string | null;
	strip: DailyStripDay[];
	line: string;
	button: string;
	action: "play" | "continue" | "result";
};

/**
 * The daily card. `playedSeconds` is the time on today's unfinished board, or
 * null when there is none.
 */
export function dailyCard(
	copy: DailyCopy,
	history: DailyHistory,
	today: string,
	playedSeconds: number | null,
): DailyCardView {
	const { daily } = copy.sudoku;
	const { current, best } = history;
	const day = dayOf(history, today);
	const head = {
		title: dailyTitle(copy, today),
		streak: current,
		streakLabel: current > 0 ? streakText(copy, current) : daily.noStreak,
		bestLabel: best > 0 ? fmt(daily.best, { n: best }) : null,
		strip: dailyStrip(copy, history, today),
	};
	if (isSolved(day)) {
		const t = formatElapsed(day?.seconds ?? 0);
		return {
			...head,
			line: fmt(daily.solvedLine, { t }),
			button: daily.seeResult,
			action: "result",
		};
	}
	const n = current + 1;
	if (playedSeconds !== null) {
		const t = formatElapsed(playedSeconds);
		return {
			...head,
			line: fmt(daily.progressLine, { t, n }),
			button: fmt(daily.continue, { t }),
			action: "continue",
		};
	}
	return {
		...head,
		line: current > 0 ? fmt(daily.keep, { n }) : daily.first,
		button: daily.play,
		action: "play",
	};
}

export type DailyCell = {
	date: string;
	day: string;
	status: "solved" | "progress" | "open";
	today: boolean;
	label: string;
};

/** The archive's calendar: its range and the 30 days, oldest first. */
export function dailyCalendar(
	copy: DailyCopy,
	history: DailyHistory,
	today: string,
	isInProgress: (date: string) => boolean,
) {
	const { a11y } = copy.sudoku.daily;
	const dates = archiveDates(today);
	const first = dates[0] ?? today;
	return {
		range: `${dayAndMonth(copy, first)} – ${dayAndMonth(copy, today)}`,
		/** Empty cells before the first day, so columns are weekdays. */
		offset: weekdayOf(first),
		cells: dates.map((date): DailyCell => {
			const status = isSolved(dayOf(history, date))
				? "solved"
				: isInProgress(date)
					? "progress"
					: "open";
			const spoken = {
				solved: a11y.solved,
				progress: a11y.inProgress,
				open: date === today ? a11y.notSolvedYet : a11y.notPlayed,
			};
			return {
				date,
				day: String(Number(date.slice(8))),
				status,
				today: date === today,
				label: [
					...(date === today ? [a11y.today] : []),
					dailyDateLabel(copy, date),
					copy.sudoku.difficulty[dailyDifficulty(date)],
					spoken[status],
				].join(", "),
			};
		}),
	};
}

/** The archive's card for the selected day. */
export function dailyDayCard(
	copy: DailyCopy,
	history: DailyHistory,
	today: string,
	date: string,
	playedSeconds: number | null,
): {
	title: string;
	line: string;
	button: string;
	action: "play" | "continue" | "replay" | "result";
} {
	const { daily } = copy.sudoku;
	const title = dailyTitle(copy, date);
	const day = dayOf(history, date);
	if (isSolved(day)) {
		const hints = day?.hints ?? 0;
		const solved = fmt(daily.solvedIn, {
			t: formatElapsed(day?.seconds ?? 0),
		});
		return {
			title,
			line: hints
				? `${solved} · ${plural(copy.locale, hints, daily.hintCount)}`
				: solved,
			...(date === today
				? { button: daily.seeResult, action: "result" }
				: { button: daily.playAgain, action: "replay" }),
		};
	}
	const t = formatElapsed(playedSeconds ?? 0);
	const open =
		playedSeconds === null ? daily.notPlayed : fmt(daily.inProgress, { t });
	return {
		title,
		line: date === today ? daily.todayCounts : open,
		...(playedSeconds === null
			? { button: daily.play, action: "play" }
			: { button: fmt(daily.continue, { t }), action: "continue" }),
	};
}

/**
 * The text a player shares: date, time and streak, and whether hints helped.
 * Never a digit of the grid. A solve that did not count says so instead of a
 * streak (`streak` null).
 */
export function dailyShareText(
	copy: DailyCopy,
	solve: {
		date: string;
		seconds: number;
		hints: number;
		streak: number | null;
	},
) {
	const { daily } = copy.sudoku;
	const solved = fmt(daily.solvedIn, { t: formatElapsed(solve.seconds) });
	const result =
		solve.streak === null ? daily.fromArchive : streakText(copy, solve.streak);
	return [
		fmt(daily.shareHead, { date: dailyDateLabel(copy, solve.date) }),
		`${solved} · ${result}`,
		...(solve.hints > 0 ? [daily.withHints] : []),
	].join("\n");
}

export type DailyCompletionView = {
	subtitle: string;
	/** The solve's time, for friends' times beside it. */
	seconds: number;
	stats: { label: string; value: string }[];
	/** The streak card; null for a solve that did not count. */
	streak: {
		label: string;
		bestLabel: string;
		newBest: boolean;
		strip: DailyStripDay[];
	} | null;
	/** "Your streak stays at 4 days", for a solve that did not count. */
	staysLabel: string;
	shareText: string;
};

/** The completion of `date`, or null while it has no recorded solve. */
export function dailyCompletion(
	copy: DailyCopy,
	history: DailyHistory,
	today: string,
	date: string,
): DailyCompletionView | null {
	const day = dayOf(history, date);
	if (!day || !isSolved(day)) return null;
	const { daily } = copy.sudoku;
	const { seconds = 0, mistakes = 0, hints = 0, counted } = day;
	const streak = counted ? (day.streak ?? 1) : null;
	return {
		seconds,
		subtitle: counted
			? dailyTitle(copy, date)
			: `${dailyTitle(copy, date)} · ${daily.fromArchive}`,
		stats: [
			{ label: daily.time, value: formatElapsed(seconds) },
			{ label: daily.mistakes, value: String(mistakes) },
			{ label: daily.hints, value: String(hints) },
		],
		streak:
			streak === null
				? null
				: {
						label: streakText(copy, streak),
						bestLabel: fmt(daily.best, { n: history.best }),
						// A first streak has no earlier best to beat.
						newBest:
							date === today &&
							history.bestBefore > 0 &&
							streak > history.bestBefore,
						strip: dailyStrip(copy, history, today),
					},
		staysLabel: plural(copy.locale, history.current, daily.archiveStays),
		shareText: dailyShareText(copy, { date, seconds, hints, streak }),
	};
}
