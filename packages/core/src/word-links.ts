import { mulberry32, type Rng, seedFromString, shuffle } from "./random";

export type WordLinkDifficulty = "easy" | "medium" | "hard" | "tricky";

type WordLinkGroup = {
	id: string;
	label: string;
	terms: string[];
	difficulty: WordLinkDifficulty;
	explanation?: string;
};

export type WordLinkPuzzle = {
	id: string;
	title?: string;
	terms: string[];
	groups: WordLinkGroup[];
};

export type WordLinkAttempt = {
	puzzleId: string;
	guesses: string[][];
	solvedGroupIds: string[];
	mistakes: number;
	mistakeLimit: number;
	status: "playing" | "won" | "lost";
	startedAt: number;
	finishedAt?: number;
	/** The board's term order; the Shuffle button changes it. */
	order: string[];
};

/** An attempt as saved before the board order was stored. */
export type StoredWordLinkAttempt = Omit<WordLinkAttempt, "order"> & {
	order?: string[];
};

type WordLinkGuessResult =
	| { type: "correct"; groupId: string; won: boolean }
	| { type: "oneAway"; lost: boolean }
	| { type: "wrong"; lost: boolean }
	| { type: "duplicateGuess" }
	| { type: "invalidSelection"; reason: string };

export const WORD_LINK_MISTAKE_LIMIT = 4;
const WORD_LINK_GROUP_SIZE = 4;
const WORD_LINK_GROUP_COUNT = 4;

const DIFFICULTY_ORDER: readonly WordLinkDifficulty[] = [
	"easy",
	"medium",
	"hard",
	"tricky",
];

const DIFFICULTY_EMOJI: Record<WordLinkDifficulty, string> = {
	easy: "🟩",
	medium: "🟨",
	hard: "🟦",
	tricky: "🟪",
};

type WordLinkValidationError = { path: string; message: string };

export function validateWordLinkPuzzle(
	puzzle: WordLinkPuzzle,
): WordLinkValidationError[] {
	const errors: WordLinkValidationError[] = [];
	if (!puzzle.id) {
		errors.push({ path: "id", message: "Puzzle id is required" });
	}
	if (puzzle.groups.length !== WORD_LINK_GROUP_COUNT) {
		errors.push({
			path: "groups",
			message: `Puzzle must have exactly ${WORD_LINK_GROUP_COUNT} groups`,
		});
	}
	const groupTerms = puzzle.groups.flatMap((group) => group.terms);
	if (
		puzzle.terms.length !== WORD_LINK_GROUP_SIZE * WORD_LINK_GROUP_COUNT ||
		groupTerms.length !== puzzle.terms.length
	) {
		errors.push({
			path: "terms",
			message: "Puzzle must have exactly 16 terms across 4 groups of 4",
		});
	}
	const seen = new Set<string>();
	for (const term of groupTerms) {
		const normalized = term.trim().toUpperCase();
		if (!normalized) {
			errors.push({ path: "terms", message: "Empty term" });
		}
		if (seen.has(normalized)) {
			errors.push({ path: "terms", message: `Duplicate term: ${term}` });
		}
		seen.add(normalized);
	}
	const termSet = new Set(puzzle.terms.map((term) => term.toUpperCase()));
	for (const [index, group] of puzzle.groups.entries()) {
		if (!group.label.trim()) {
			errors.push({
				path: `groups[${index}].label`,
				message: "Group label is required",
			});
		}
		if (group.terms.length !== WORD_LINK_GROUP_SIZE) {
			errors.push({
				path: `groups[${index}].terms`,
				message: "Each group needs exactly 4 terms",
			});
		}
		for (const term of group.terms) {
			if (!termSet.has(term.toUpperCase())) {
				errors.push({
					path: `groups[${index}].terms`,
					message: `Group term missing from puzzle terms: ${term}`,
				});
			}
		}
	}
	const difficulties = new Set(puzzle.groups.map((group) => group.difficulty));
	if (difficulties.size !== puzzle.groups.length) {
		errors.push({
			path: "groups",
			message: "Each group must have a distinct difficulty",
		});
	}
	return errors;
}

/**
 * A shuffled starting order in which no row of 4 holds a whole group, so the
 * board is never solved on sight. A row that does is broken up by swapping
 * its last term with the first term of the next row; that swap cannot make
 * the next row a whole group, because the group's other 3 terms stay behind.
 */
export function getWordLinkStartOrder(
	puzzle: WordLinkPuzzle,
	rng: Rng = Math.random,
): string[] {
	const order = shuffle(puzzle.terms, rng);
	const rowCount = Math.floor(order.length / WORD_LINK_GROUP_SIZE);
	for (let row = 0; row < rowCount; row += 1) {
		const start = row * WORD_LINK_GROUP_SIZE;
		if (
			isWholeGroup(puzzle, order.slice(start, start + WORD_LINK_GROUP_SIZE))
		) {
			const last = start + WORD_LINK_GROUP_SIZE - 1;
			const next = ((row + 1) % rowCount) * WORD_LINK_GROUP_SIZE;
			[order[last], order[next]] = [order[next], order[last]];
		}
	}
	return order;
}

/** True when the terms are exactly one group's 4 terms. */
function isWholeGroup(puzzle: WordLinkPuzzle, terms: string[]) {
	const upper = new Set(terms.map((term) => term.toUpperCase()));
	return puzzle.groups.some(
		(group) =>
			group.terms.length === upper.size &&
			group.terms.every((term) => upper.has(term.toUpperCase())),
	);
}

/** The UTC calendar date the daily puzzle and its order follow. */
function utcDateKey(date: Date) {
	return date.toISOString().slice(0, 10);
}

/**
 * The daily's order source: the puzzle id plus the UTC date, so every player
 * sees the same board on the same day and a new one the next time it comes
 * round.
 */
export function getWordLinkDailyRng(puzzleId: string, date: Date): Rng {
	return mulberry32(seedFromString(`${puzzleId}:${utcDateKey(date)}`));
}

export function createWordLinkAttempt(
	puzzle: WordLinkPuzzle,
	now = Date.now(),
	rng: Rng = Math.random,
): WordLinkAttempt {
	return {
		puzzleId: puzzle.id,
		guesses: [],
		solvedGroupIds: [],
		mistakes: 0,
		mistakeLimit: WORD_LINK_MISTAKE_LIMIT,
		status: "playing",
		startedAt: now,
		order: getWordLinkStartOrder(puzzle, rng),
	};
}

function isOrderOf(puzzle: WordLinkPuzzle, order: readonly string[]) {
	if (order.length !== puzzle.terms.length) {
		return false;
	}
	const sorted = (terms: readonly string[]) =>
		terms
			.map((term) => term.toUpperCase())
			.sort()
			.join("|");
	return sorted(order) === sorted(puzzle.terms);
}

/**
 * The saved attempt for this puzzle, or a new one. A saved attempt keeps its
 * order; one saved without an order, or with an order that no longer matches
 * the puzzle's terms, keeps its progress and gets a fresh starting order.
 */
export function resumeWordLinkAttempt(
	puzzle: WordLinkPuzzle,
	saved: StoredWordLinkAttempt | undefined,
	rng: Rng = Math.random,
	now = Date.now(),
): WordLinkAttempt {
	if (!saved || saved.puzzleId !== puzzle.id) {
		return createWordLinkAttempt(puzzle, now, rng);
	}
	const order =
		saved.order && isOrderOf(puzzle, saved.order)
			? saved.order
			: getWordLinkStartOrder(puzzle, rng);
	return { ...saved, order };
}

/** The attempt with its board order shuffled again. */
export function shuffleWordLinkOrder(
	attempt: WordLinkAttempt,
	rng: Rng = Math.random,
): WordLinkAttempt {
	return { ...attempt, order: shuffle(attempt.order, rng) };
}

function normalizeGuess(terms: string[]) {
	return terms
		.map((term) => term.toUpperCase())
		.sort()
		.join("|");
}

export function getSolvedTerms(
	puzzle: WordLinkPuzzle,
	attempt: WordLinkAttempt,
) {
	const solved = new Set<string>();
	for (const groupId of attempt.solvedGroupIds) {
		const group = puzzle.groups.find((candidate) => candidate.id === groupId);
		for (const term of group?.terms ?? []) {
			solved.add(term.toUpperCase());
		}
	}
	return solved;
}

/**
 * Apply a guess of exactly 4 unsolved terms. Returns the result and the next
 * attempt state; the input attempt is never mutated. Duplicate wrong guesses
 * and invalid selections do not consume a mistake.
 */
export function submitWordLinkGuess(
	puzzle: WordLinkPuzzle,
	attempt: WordLinkAttempt,
	terms: string[],
	now = Date.now(),
): { result: WordLinkGuessResult; attempt: WordLinkAttempt } {
	if (attempt.status !== "playing") {
		return {
			result: { type: "invalidSelection", reason: "Puzzle already finished" },
			attempt,
		};
	}
	if (terms.length !== WORD_LINK_GROUP_SIZE) {
		return {
			result: { type: "invalidSelection", reason: "Select exactly 4 words" },
			attempt,
		};
	}
	const upper = terms.map((term) => term.toUpperCase());
	if (new Set(upper).size !== WORD_LINK_GROUP_SIZE) {
		return {
			result: { type: "invalidSelection", reason: "Duplicate words selected" },
			attempt,
		};
	}
	const puzzleTerms = new Set(puzzle.terms.map((term) => term.toUpperCase()));
	const solvedTerms = getSolvedTerms(puzzle, attempt);
	for (const term of upper) {
		if (!puzzleTerms.has(term)) {
			return {
				result: {
					type: "invalidSelection",
					reason: `Not in this puzzle: ${term}`,
				},
				attempt,
			};
		}
		if (solvedTerms.has(term)) {
			return {
				result: {
					type: "invalidSelection",
					reason: "That word is already solved",
				},
				attempt,
			};
		}
	}

	const key = normalizeGuess(terms);
	if (attempt.guesses.some((guess) => normalizeGuess(guess) === key)) {
		return { result: { type: "duplicateGuess" }, attempt };
	}

	const guesses = [...attempt.guesses, [...terms]];
	const matched = puzzle.groups.find(
		(group) =>
			!attempt.solvedGroupIds.includes(group.id) &&
			group.terms.every((term) => upper.includes(term.toUpperCase())),
	);
	if (matched) {
		const solvedGroupIds = [...attempt.solvedGroupIds, matched.id];
		const won = solvedGroupIds.length === puzzle.groups.length;
		return {
			result: { type: "correct", groupId: matched.id, won },
			attempt: {
				...attempt,
				guesses,
				solvedGroupIds,
				status: won ? "won" : "playing",
				finishedAt: won ? now : undefined,
			},
		};
	}

	const bestOverlap = Math.max(
		...puzzle.groups
			.filter((group) => !attempt.solvedGroupIds.includes(group.id))
			.map(
				(group) =>
					group.terms.filter((term) => upper.includes(term.toUpperCase()))
						.length,
			),
	);
	const mistakes = attempt.mistakes + 1;
	const lost = mistakes >= attempt.mistakeLimit;
	const next: WordLinkAttempt = {
		...attempt,
		guesses,
		mistakes,
		status: lost ? "lost" : "playing",
		finishedAt: lost ? now : undefined,
	};
	if (bestOverlap === WORD_LINK_GROUP_SIZE - 1) {
		return { result: { type: "oneAway", lost }, attempt: next };
	}
	return { result: { type: "wrong", lost }, attempt: next };
}

function groupForGuess(puzzle: WordLinkPuzzle, guessTerm: string) {
	const upper = guessTerm.toUpperCase();
	return puzzle.groups.find((group) =>
		group.terms.some((term) => term.toUpperCase() === upper),
	);
}

/**
 * Spoiler-free share text: one emoji row per guess showing which group each
 * guessed term belonged to. No terms or labels are revealed.
 */
export function buildWordLinkShareText(
	puzzle: WordLinkPuzzle,
	attempt: WordLinkAttempt,
	label = puzzle.title ?? puzzle.id,
) {
	const rows = attempt.guesses.map((guess) =>
		guess
			.map((term) => {
				const group = groupForGuess(puzzle, term);
				return group ? DIFFICULTY_EMOJI[group.difficulty] : "⬜";
			})
			.join(""),
	);
	const outcome =
		attempt.status === "won"
			? `Solved with ${attempt.mistakes}/${attempt.mistakeLimit} mistakes`
			: attempt.status === "lost"
				? "Out of guesses"
				: "In progress";
	return [`Word Links — ${label}`, outcome, ...rows].join("\n");
}

export function sortGroupsByDifficulty(groups: WordLinkGroup[]) {
	return [...groups].sort(
		(a, b) =>
			DIFFICULTY_ORDER.indexOf(a.difficulty) -
			DIFFICULTY_ORDER.indexOf(b.difficulty),
	);
}

/** Deterministic daily puzzle: same UTC date resolves to the same puzzle id. */
export function getDailyPuzzleId(
	puzzles: readonly WordLinkPuzzle[],
	date = new Date(),
) {
	if (puzzles.length === 0) {
		throw new Error("No puzzles available");
	}
	const epochDay = Math.floor(date.getTime() / 86_400_000);
	return puzzles[epochDay % puzzles.length].id;
}
