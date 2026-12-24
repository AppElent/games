// The live quiz's host report: ranked totals, the per-question CSV and
// per-question accuracy, from the session's participants and answers.
import type { AvatarMotif, PlayerHue } from "@arcadeclub/core/avatars";
import { removedBefore } from "@arcadeclub/core/sessions";
import { toCsv } from "#/lib/games/csv";

export type ResultParticipant = {
	_id: string;
	displayName: string;
	avatar?: AvatarMotif;
	hue?: PlayerHue;
	role: "host" | "player" | "watcher";
	kickedAt?: number;
};

type ResultAnswer = {
	participantId: string;
	questionId: string;
	selectedChoiceIds: string[];
	correct: boolean;
	score: number;
};

type ResultQuestion = {
	id: string;
	prompt: string;
	choices: { id: string; label: string }[];
	correctChoiceIds: string[];
};

/**
 * The answers a quiz's report counts: not those of a player the host removed
 * during it, who is off the quiz and its winners (`removedBefore`).
 */
export function countedAnswers<A extends { participantId: string }>(
	participants: ResultParticipant[],
	answers: A[],
	endedAt: number | undefined,
) {
	const removed = new Set(
		participants
			.filter((participant) => removedBefore(participant, endedAt))
			.map((participant) => participant._id),
	);
	return answers.filter((answer) => !removed.has(answer.participantId));
}

/**
 * The quiz's ranked totals for who answered (pass `countedAnswers`): its host
 * only asked, also when the hosting moved during the quiz.
 */
export function buildScoreboard(
	participants: ResultParticipant[],
	answers: ResultAnswer[],
) {
	const totals = new Map<string, { score: number; correct: number }>();
	for (const answer of answers) {
		const entry = totals.get(answer.participantId) ?? { score: 0, correct: 0 };
		entry.score += answer.score;
		entry.correct += answer.correct ? 1 : 0;
		totals.set(answer.participantId, entry);
	}
	return participants
		.filter((participant) => totals.has(participant._id))
		.map((participant) => ({
			participantId: participant._id,
			displayName: participant.displayName,
			avatar: participant.avatar ?? null,
			hue: participant.hue ?? null,
			score: totals.get(participant._id)?.score ?? 0,
			correct: totals.get(participant._id)?.correct ?? 0,
		}))
		.sort((a, b) => b.score - a.score);
}

/**
 * Per-player CSV: rank, player, score, correct count, then one column per
 * question with that player's score for it.
 */
export function buildQuizResultsCsv(
	participants: ResultParticipant[],
	answers: ResultAnswer[],
	questions: ResultQuestion[],
): string {
	const scoreboard = buildScoreboard(participants, answers);
	const byParticipantAndQuestion = new Map<string, ResultAnswer>();
	for (const answer of answers) {
		byParticipantAndQuestion.set(
			`${answer.participantId}:${answer.questionId}`,
			answer,
		);
	}
	const header = [
		"Rank",
		"Player",
		"Score",
		"Correct",
		...questions.map((question, index) => `Q${index + 1}: ${question.prompt}`),
	];
	const rows = scoreboard.map((entry, index) => [
		index + 1,
		entry.displayName,
		entry.score,
		entry.correct,
		...questions.map((question) => {
			const answer = byParticipantAndQuestion.get(
				`${entry.participantId}:${question.id}`,
			);
			return answer ? answer.score : "";
		}),
	]);
	return toCsv([header, ...rows]);
}

/** Per-question accuracy stats for the host report. */
export function buildQuestionStats(
	answers: ResultAnswer[],
	questions: ResultQuestion[],
) {
	return questions.map((question, index) => {
		const questionAnswers = answers.filter(
			(answer) => answer.questionId === question.id,
		);
		const correct = questionAnswers.filter((answer) => answer.correct).length;
		return {
			questionId: question.id,
			index,
			prompt: question.prompt,
			answered: questionAnswers.length,
			correct,
			accuracy:
				questionAnswers.length === 0
					? 0
					: Math.round((correct / questionAnswers.length) * 100),
		};
	});
}
