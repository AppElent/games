import {
	buildScoreboard,
	type ResultParticipant,
} from "#/lib/games/quiz-report";
import { fmt, useMessages } from "#/lib/i18n";

type Answer = {
	participantId: string;
	questionId: string;
	selectedChoiceIds: string[];
	score: number;
	correct: boolean;
};

/**
 * The quiz's ranking: who answered (the bundle leaves out who the host
 * removed), its host never, also when the hosting moved. While the quiz is on,
 * the players yet to answer follow at zero.
 */
export function Scoreboard({
	participants,
	answers,
	finished,
}: {
	participants: ResultParticipant[];
	answers: Answer[];
	finished: boolean;
}) {
	const messages = useMessages();
	const scored = buildScoreboard(participants, answers);
	const waiting = finished
		? []
		: participants
				.filter(
					(participant) =>
						participant.role === "player" &&
						!participant.kickedAt &&
						!scored.some((row) => row.participantId === participant._id),
				)
				.map((participant) => ({
					participantId: participant._id,
					displayName: participant.displayName,
					score: 0,
					correct: 0,
				}));
	const rows = [...scored, ...waiting];

	return (
		<section className="club-panel rounded-lg p-4">
			<h2 className="mb-3 club-panel-heading">
				{messages.common.results.scoreboard}
			</h2>
			{rows.length === 0 ? (
				<p className="text-sm text-slate-400">
					{messages.games.quiz.scoreboard.playersWillAppear}
				</p>
			) : (
				<ol className="space-y-2">
					{rows.map((row, index) => (
						<li
							key={row.participantId}
							className="grid grid-cols-[2rem_1fr_auto] items-center gap-3 rounded-md bg-white/5 px-3 py-2 text-sm"
						>
							<span className="text-slate-400">{index + 1}</span>
							<span className="font-semibold text-white">
								{row.displayName}
							</span>
							<span className="text-right">
								<span className="block font-bold text-cyan-200">
									{row.score}
								</span>
								<span className="text-xs text-slate-400">
									{fmt(messages.games.quiz.scoreboard.correctCount, {
										count: row.correct,
									})}
								</span>
							</span>
						</li>
					))}
				</ol>
			)}
		</section>
	);
}
