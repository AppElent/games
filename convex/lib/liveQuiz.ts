import { removedBefore } from "@arcadeclub/core/sessions";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { listParticipants } from "./gameSession";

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
 * Who played a finished live quiz and who won it, without reading its answers,
 * so a profile of many quizzes stays within Convex's limits. A quiz keeps both
 * as it ends. One finished before it kept its players counts who held a
 * player's seat, and its stored winners, less who the host removed during it:
 * such a quiz whose only winner was removed names nobody rather than them.
 */
export async function finishedQuizOutcome(
	ctx: ReadCtx,
	session: Doc<"gameSessions">,
	state: Pick<Doc<"liveQuizStates">, "players"> | null,
): Promise<QuizOutcome> {
	if (state?.players) {
		return {
			players: state.players,
			winners: session.winnerParticipantIds ?? [],
		};
	}
	const kept = (await listParticipants(ctx, session._id)).filter(
		(participant) => !removedBefore(participant, session.endedAt),
	);
	const winners = (session.winnerParticipantIds ?? []).filter((id) =>
		kept.some((participant) => participant._id === id),
	);
	return {
		players: kept
			.filter(
				(participant) =>
					participant.role === "player" || winners.includes(participant._id),
			)
			.map((participant) => participant._id),
		winners,
	};
}
