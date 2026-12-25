import {
	type StoredWordLinkAttempt,
	type WordLinkAttempt,
	wordLinkDay,
} from "@arcadeclub/core/word-links";
import { WORD_LINK_PUZZLES } from "@arcadeclub/core/word-links-puzzles";
import { readJson, writeJson } from "#/lib/games/local-store";

const ATTEMPTS_KEY = "arcade-club.word-links.attempts";
const STREAK_KEY = "arcade-club.word-links.streak";

/** Attempts saved before the board order was stored have no `order`. */
type AttemptStore = Record<
	string,
	StoredWordLinkAttempt & { dailyDay?: number }
>;

type WordLinkStreak = {
	current: number;
	best: number;
	lastWonDay?: number;
	lastPlayedDay?: number;
};

function legacyDailyId(startedAt: number) {
	const utcDay = Math.floor(startedAt / 86_400_000);
	return WORD_LINK_PUZZLES[utcDay % WORD_LINK_PUZZLES.length]?.id;
}

export function loadWordLinkAttempt(
	puzzleId: string,
	dailyDate?: Date,
): StoredWordLinkAttempt | undefined {
	const store = readJson<AttemptStore>(ATTEMPTS_KEY, {});
	const saved = store[dailyDate ? "daily" : `practice:${puzzleId}`];
	if (
		saved &&
		(!dailyDate ||
			(saved.puzzleId === puzzleId &&
				saved.dailyDay === wordLinkDay(dailyDate)))
	)
		return saved;

	// Remove when support for pre-split browser saves ends. They have no
	// mode, so infer it from the UTC rotation in effect when play started.
	const legacy = store[puzzleId];
	if (!legacy) return;
	const wasDaily = legacyDailyId(legacy.startedAt) === puzzleId;
	if (!dailyDate) return wasDaily ? undefined : legacy;
	return wasDaily &&
		wordLinkDay(new Date(legacy.startedAt)) === wordLinkDay(dailyDate)
		? legacy
		: undefined;
}

export function saveWordLinkAttempt(
	attempt: WordLinkAttempt,
	dailyDate?: Date,
) {
	// A still-open board may finish after today's slot has been replaced.
	if (dailyDate && wordLinkDay(dailyDate) !== wordLinkDay(new Date())) return;
	const store = readJson<AttemptStore>(ATTEMPTS_KEY, {});
	if (dailyDate) store.daily = { ...attempt, dailyDay: wordLinkDay(dailyDate) };
	else store[`practice:${attempt.puzzleId}`] = attempt;
	writeJson(ATTEMPTS_KEY, store);
}

export function loadWordLinkStreak(): WordLinkStreak {
	const streak = readJson<WordLinkStreak>(STREAK_KEY, { current: 0, best: 0 });
	if (streak.lastPlayedDay !== undefined || streak.lastWonDay === undefined)
		return streak;

	// Until the first local result, the old streak names the UTC day of
	// submission. Only a matching legacy daily win tells us its local date.
	// If that save was overwritten, preserve the recorded date as-is.
	const attempts = readJson<AttemptStore>(ATTEMPTS_KEY, {});
	for (const [key, saved] of Object.entries(attempts)) {
		if (
			saved?.status === "won" &&
			saved.finishedAt !== undefined &&
			key === saved.puzzleId &&
			key === legacyDailyId(saved.startedAt) &&
			Math.floor(saved.finishedAt / 86_400_000) === streak.lastWonDay
		) {
			return { ...streak, lastWonDay: wordLinkDay(new Date(saved.finishedAt)) };
		}
	}
	return streak;
}

/**
 * Record a finished DAILY attempt. Practice puzzles never call this, so they
 * never affect the streak. Returns the updated streak.
 */
export function recordDailyResult(
	won: boolean,
	dailyDate: Date,
): WordLinkStreak {
	const streak = loadWordLinkStreak();
	const today = wordLinkDay(new Date());
	const lastResult = streak.lastPlayedDay ?? streak.lastWonDay;
	if (
		wordLinkDay(dailyDate) !== today ||
		(lastResult !== undefined && lastResult >= today)
	) {
		return streak;
	}
	const next: WordLinkStreak = won
		? {
				current: streak.lastWonDay === today - 1 ? streak.current + 1 : 1,
				best: 0,
				lastWonDay: today,
			}
		: { current: 0, best: streak.best, lastWonDay: streak.lastWonDay };
	next.lastPlayedDay = today;
	next.best = Math.max(streak.best, next.current);
	writeJson(STREAK_KEY, next);
	return next;
}
