import { quizOutcome } from "@arcadeclub/core/quiz";
import { removedBefore } from "@arcadeclub/core/sessions";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

type ReadCtx = QueryCtx | MutationCtx;

/**
 * The answers a live quiz counts, in one read: not those of a player the host
 * removed during it, who is off the quiz, its scores and its winners.
 */
export async function countedQuizAnswers(
	ctx: ReadCtx,
	session: Doc<"gameSessions">,
	participants: Doc<"sessionParticipants">[],
) {
	const removed = new Set(
		participants
			.filter((participant) => removedBefore(participant, session.endedAt))
			.map((participant) => participant._id),
	);
	const answers = await ctx.db
		.query("liveQuizAnswers")
		.withIndex("by_session", (q) => q.eq("sessionId", session._id))
		.collect();
	return answers.filter((answer) => !removed.has(answer.participantId));
}

export type QuizOutcome = {
	players: Id<"sessionParticipants">[];
	winners: Id<"sessionParticipants">[];
};

/**
 * Who played a live quiz and who won it. A quiz keeps both as it ends; one
 * finished before it kept its players works them out from its counted answers,
 * so a winner the host removed during it neither wins nor hides the next best.
 * Pass the counted answers when they are already read.
 */
export async function quizOutcomeOf(
	ctx: ReadCtx,
	session: Doc<"gameSessions">,
	state: Pick<Doc<"liveQuizStates">, "players"> | null,
	participants: Doc<"sessionParticipants">[],
	counted?: Doc<"liveQuizAnswers">[],
): Promise<QuizOutcome> {
	if (session.status === "completed" && state?.players) {
		return {
			players: state.players,
			winners: session.winnerParticipantIds ?? [],
		};
	}
	return quizOutcome(
		participants.map((participant) => participant._id),
		counted ?? (await countedQuizAnswers(ctx, session, participants)),
	);
}
