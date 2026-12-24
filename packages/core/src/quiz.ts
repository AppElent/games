export const QUIZ_PHASES = [
	"lobby",
	"question",
	"reveal",
	"scoreboard",
	"finished",
] as const;
export type QuizPhase = (typeof QUIZ_PHASES)[number];

export type QuizQuestionDraft = {
	id: string;
	prompt: string;
	choices: { id: string; label: string }[];
	correctChoiceIds: string[];
	durationSeconds: number;
	points: number;
};

/** What a new or imported question gets when it names no time or points. */
export const DEFAULT_QUESTION_SECONDS = 20;
export const DEFAULT_QUESTION_POINTS = 1000;

const CHOICE_IDS = ["a", "b", "c", "d"] as const;

/**
 * Parses spreadsheet rows pasted as TSV into quiz questions.
 * Columns: prompt, choice 1, choice 2, [choice 3], [choice 4],
 * correct (1-based, comma-separated for multi), [seconds], [points].
 */
export function parseQuizQuestionsTsv(input: string): {
	questions: QuizQuestionDraft[];
	errors: string[];
} {
	const questions: QuizQuestionDraft[] = [];
	const errors: string[] = [];
	const lines = input
		.split(/\r?\n/)
		.map((line) => line.trimEnd())
		.filter((line) => line.trim().length > 0);
	lines.forEach((line, index) => {
		const rowLabel = `Row ${index + 1}`;
		const cells = line.split("\t").map((cell) => cell.trim());
		const [prompt, ...rest] = cells;
		if (!prompt) {
			errors.push(`${rowLabel}: missing prompt`);
			return;
		}
		if (rest.length < 3) {
			errors.push(`${rowLabel}: needs at least two choices`);
			return;
		}
		// The trailing columns are [correct] or [correct, seconds] or
		// [correct, seconds, points]; everything before them is choices.
		// Choice labels may be numeric too, so try the smallest trailing
		// width that yields a valid interpretation.
		let parsed:
			| { choiceLabels: string[]; correctIndexes: number[]; meta: string[] }
			| undefined;
		for (
			let metaSize = 1;
			metaSize <= Math.min(3, rest.length - 2);
			metaSize += 1
		) {
			const choiceLabels = rest.slice(0, rest.length - metaSize);
			if (choiceLabels.length > 4 || choiceLabels.some((label) => !label)) {
				continue;
			}
			const meta = rest.slice(rest.length - metaSize);
			const correctParts = meta[0].split(",").map((value) => value.trim());
			const correctIndexes = correctParts.map((value) =>
				/^\d+$/.test(value) ? Number.parseInt(value, 10) : Number.NaN,
			);
			if (
				correctIndexes.length === 0 ||
				correctIndexes.some(
					(value) =>
						!Number.isFinite(value) || value < 1 || value > choiceLabels.length,
				)
			) {
				continue;
			}
			parsed = { choiceLabels, correctIndexes, meta };
			break;
		}
		if (!parsed) {
			const maxChoices = Math.min(4, rest.length - 1);
			errors.push(
				`${rowLabel}: correct column must list choice numbers 1-${maxChoices}`,
			);
			return;
		}
		const durationSeconds = Number.parseInt(parsed.meta[1] ?? "", 10);
		const points = Number.parseInt(parsed.meta[2] ?? "", 10);
		questions.push({
			id: `q${index + 1}`,
			prompt,
			choices: parsed.choiceLabels.map((label, choiceIndex) => ({
				id: CHOICE_IDS[choiceIndex],
				label,
			})),
			correctChoiceIds: parsed.correctIndexes.map(
				(value) => CHOICE_IDS[value - 1],
			),
			durationSeconds:
				Number.isFinite(durationSeconds) && durationSeconds > 0
					? durationSeconds
					: DEFAULT_QUESTION_SECONDS,
			points:
				Number.isFinite(points) && points > 0
					? points
					: DEFAULT_QUESTION_POINTS,
		});
	});
	return { questions, errors };
}

export function isCorrectAnswer(selected: string[], correct: string[]) {
	if (selected.length !== correct.length) {
		return false;
	}
	const selectedSet = new Set(selected);
	return correct.every((answer) => selectedSet.has(answer));
}

export function calculateAnswerScore({
	correct,
	basePoints,
	answeredInMs,
	questionDurationMs,
}: {
	correct: boolean;
	basePoints: number;
	answeredInMs?: number;
	questionDurationMs?: number;
}) {
	if (!correct) {
		return 0;
	}
	if (!answeredInMs || !questionDurationMs || questionDurationMs <= 0) {
		return basePoints;
	}
	const remainingRatio = Math.max(
		0,
		Math.min(1, (questionDurationMs - answeredInMs) / questionDurationMs),
	);
	const speedBonusRatio = Math.min(1, remainingRatio / 0.75) * 0.25;
	return Math.round(basePoints + basePoints * speedBonusRatio);
}

/**
 * Totals per participant, highest first (ties in order of first answer), and
 * who won: everyone on the top score, nobody when that score is zero. Only
 * participants who answered appear.
 */
export function summarizeScores<P extends string>(
	answers: readonly { participantId: P; score: number }[],
) {
	const totals = new Map<P, number>();
	for (const answer of answers) {
		totals.set(
			answer.participantId,
			(totals.get(answer.participantId) ?? 0) + answer.score,
		);
	}
	const ranking = Array.from(totals, ([participantId, score]) => ({
		participantId,
		score,
	})).sort((a, b) => b.score - a.score);
	const topScore = Math.max(0, ranking[0]?.score ?? 0);
	return {
		ranking,
		winners: ranking
			.filter(({ score }) => score === topScore && topScore > 0)
			.map(({ participantId }) => participantId),
	};
}

/**
 * A quiz's players and winners from the answers it counts (`summarizeScores`'s
 * caller leaves out who the host removed during it): who answered, in join
 * order, and the top scorers.
 */
export function quizOutcome<P extends string>(
	participantIds: readonly P[],
	counted: readonly { participantId: P; score: number }[],
) {
	const answered = new Set(counted.map((answer) => answer.participantId));
	return {
		players: participantIds.filter((id) => answered.has(id)),
		winners: summarizeScores(counted).winners,
	};
}

/**
 * What changes when the host moves the quiz on, or `null` when it is over. The
 * scoreboard after the last question leads to the end.
 */
export function getNextQuizPhase(
	state: { phase: QuizPhase; currentQuestionIndex: number },
	questionCount: number,
	now: number,
) {
	switch (state.phase) {
		case "lobby":
			return {
				phase: "question" as const,
				questionStartedAt: now,
				showCorrectAnswer: false,
			};
		case "question":
			return { phase: "reveal" as const, showCorrectAnswer: true };
		case "reveal":
			return { phase: "scoreboard" as const };
		case "scoreboard": {
			const nextQuestionIndex = state.currentQuestionIndex + 1;
			return nextQuestionIndex >= questionCount
				? {
						phase: "finished" as const,
						questionStartedAt: undefined,
						showCorrectAnswer: true,
					}
				: {
						phase: "question" as const,
						currentQuestionIndex: nextQuestionIndex,
						questionStartedAt: now,
						showCorrectAnswer: false,
					};
		}
		case "finished":
			return null;
	}
}
