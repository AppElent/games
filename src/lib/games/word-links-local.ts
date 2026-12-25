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

	// Until pre-split saves age out, infer mode from the old UTC rotation.
	const legacy = store[puzzleId];
	if (!legacy) return;
	const utcDay = Math.floor(legacy.startedAt / 86_400_000);
	const wasDaily =
		WORD_LINK_PUZZLES[utcDay % WORD_LINK_PUZZLES.length]?.id === puzzleId;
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
	return readJson<WordLinkStreak>(STREAK_KEY, { current: 0, best: 0 });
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
	if (
		wordLinkDay(dailyDate) !== today ||
		(streak.lastPlayedDay ?? streak.lastWonDay) === today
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
