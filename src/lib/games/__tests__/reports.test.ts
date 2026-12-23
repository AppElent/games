import { describe, expect, it } from "vitest";
import { toCsv } from "../csv";
import {
	buildQuestionStats,
	buildQuizResultsCsv,
	buildScoreboard,
	countedAnswers,
} from "../quiz-report";

const PARTICIPANTS = [
	{ _id: "host", displayName: "Eric", role: "host" as const },
	{ _id: "p1", displayName: "Anna", role: "player" as const },
	{ _id: "p2", displayName: 'Bob "The Quiz" Jones', role: "player" as const },
	{
		_id: "p3",
		displayName: "Kicked",
		role: "player" as const,
		kickedAt: 123,
	},
];

const QUESTIONS = [
	{
		id: "q1",
		prompt: "First, question?",
		choices: [
			{ id: "a", label: "A" },
			{ id: "b", label: "B" },
		],
		correctChoiceIds: ["a"],
	},
	{
		id: "q2",
		prompt: "Second",
		choices: [
			{ id: "a", label: "A" },
			{ id: "b", label: "B" },
		],
		correctChoiceIds: ["b"],
	},
];

const ANSWERS = [
	{
		participantId: "p1",
		questionId: "q1",
		selectedChoiceIds: ["a"],
		correct: true,
		score: 1200,
	},
	{
		participantId: "p2",
		questionId: "q1",
		selectedChoiceIds: ["b"],
		correct: false,
		score: 0,
	},
	{
		participantId: "p2",
		questionId: "q2",
		selectedChoiceIds: ["b"],
		correct: true,
		score: 1000,
	},
];

describe("results helpers", () => {
	it("escapes CSV cells with quotes and commas", () => {
		expect(toCsv([["a,b", 'say "hi"', "plain"]])).toBe(
			'"a,b","say ""hi""",plain',
		);
	});

	it("counts no answers of a player removed during the quiz, but keeps one removed after", () => {
		const kickedAnswer = { ...ANSWERS[0], participantId: "p3", score: 5000 };
		const answers = [...ANSWERS, kickedAnswer];
		const during = buildScoreboard(
			PARTICIPANTS,
			countedAnswers(PARTICIPANTS, answers, 200),
		);
		expect(during.map((entry) => entry.participantId)).toEqual(["p1", "p2"]);
		const after = buildScoreboard(
			PARTICIPANTS,
			countedAnswers(PARTICIPANTS, answers, 100),
		);
		expect(after[0]?.participantId).toBe("p3");
		expect(
			buildQuestionStats(
				countedAnswers(PARTICIPANTS, answers, 200),
				QUESTIONS,
			)[0],
		).toMatchObject({ answered: 2 });
	});

	it("ranks players by score and excludes host and kicked players", () => {
		const board = buildScoreboard(PARTICIPANTS, ANSWERS);
		expect(board.map((entry) => entry.participantId)).toEqual(["p1", "p2"]);
		expect(board[0]).toMatchObject({ score: 1200, correct: 1 });
	});

	it("builds a CSV with one column per question", () => {
		const csv = buildQuizResultsCsv(PARTICIPANTS, ANSWERS, QUESTIONS);
		const lines = csv.split("\r\n");
		expect(lines[0]).toContain('"Q1: First, question?"');
		expect(lines[0]).toContain("Q2: Second");
		expect(lines[1].startsWith("1,Anna,1200,1")).toBe(true);
		expect(lines[2]).toContain('"Bob ""The Quiz"" Jones"');
	});

	it("computes per-question accuracy", () => {
		const stats = buildQuestionStats(ANSWERS, QUESTIONS);
		expect(stats[0]).toMatchObject({ answered: 2, correct: 1, accuracy: 50 });
		expect(stats[1]).toMatchObject({ answered: 1, correct: 1, accuracy: 100 });
	});
});
