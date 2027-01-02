import type { AvatarMotif, PlayerHue } from "@arcadeclub/core/avatars";
import { resultGroups } from "@arcadeclub/core/profile-text";
import { useQuery } from "convex/react";
import { Download, Trophy } from "lucide-react";
import { Avatar } from "#/components/profile/Avatar";
import { downloadCsv, toCsv } from "#/lib/games/csv";
import {
	buildQuestionStats,
	buildQuizResultsCsv,
	buildScoreboard,
	countedAnswers,
	type ResultParticipant,
} from "#/lib/games/quiz-report";
import { fmt, useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";
import type { Doc, Id } from "../../../convex/_generated/dataModel";

/** Who played, as `profile.results` lists them, the computer named. */
export type ReportPlayer = {
	participantId: string | null;
	name: string;
	avatar: AvatarMotif | null;
	hue: PlayerHue | null;
	won: boolean;
};

/**
 * A finished session's report under the results header. Only the live quiz
 * keeps scores, from its answers, and ranks them; every other game lists who
 * played in seat order, the computer at a card or dice table too, and marks
 * who won.
 */
export function SessionReport({
	session,
	participants,
	players,
	clockTeams,
}: {
	clockTeams?: string[][];
	session: Pick<Doc<"gameSessions">, "_id" | "gameType" | "endedAt">;
	participants: ResultParticipant[];
	players: ReportPlayer[];
}) {
	return session.gameType === "live-quiz" ? (
		<QuizReport
			sessionId={session._id}
			endedAt={session.endedAt}
			participants={participants}
		/>
	) : (
		<PlayersSection players={players} clockTeams={clockTeams} />
	);
}

/** Who played a game that keeps no scores, unranked, its winners marked. */
function PlayersSection({
	players,
	clockTeams,
}: {
	players: ReportPlayer[];
	clockTeams?: string[][];
}) {
	const messages = useMessages();
	if (!clockTeams && players.length === 0) {
		return (
			<section className="club-panel rounded-lg p-5 text-[var(--club-muted)]">
				{messages.common.results.noScores}
			</section>
		);
	}
	return (
		<section className="club-panel rounded-lg p-5">
			<h2 className="mb-3 club-panel-heading">
				{messages.common.results.players}
			</h2>
			{resultGroups(
				players,
				clockTeams,
				messages.games.beatTheClock.teams,
				messages.common.results.unknownTeam,
			).map((group) => (
				<div key={group.title} className="space-y-2 mb-3">
					{group.title && <h3 className="font-bold">{group.title}</h3>}
					<ul className="space-y-2">
						{group.players.map((player, index) => (
							<li
								key={player.participantId ?? `bot-${index}`}
								className="flex items-center justify-between gap-3 rounded-md bg-[var(--club-line)] px-4 py-2.5"
							>
								<span className="flex min-w-0 items-center gap-2 font-bold text-[var(--club-text)]">
									<Avatar
										name={player.name}
										avatar={player.avatar}
										hue={player.hue}
										size={24}
									/>
									<span className="truncate">{player.name}</span>
								</span>
								{player.won ? (
									<span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-bold text-[var(--club-amber)]">
										<Trophy className="h-4 w-4" aria-hidden />
										{messages.profile.me.result.won}
									</span>
								) : null}
							</li>
						))}
					</ul>
				</div>
			))}
		</section>
	);
}

/** The quiz's scores from its answers, then each question's accuracy. */
function QuizReport({
	sessionId,
	endedAt,
	participants,
}: {
	sessionId: Id<"gameSessions">;
	endedAt: number | undefined;
	participants: ResultParticipant[];
}) {
	const messages = useMessages();
	const quizBundle = useQuery(api.quiz.getBundle, { sessionId });
	if (quizBundle === undefined) {
		return null;
	}
	const quizSet = quizBundle?.quizSet ?? null;
	const answers = countedAnswers(
		participants,
		quizBundle?.answers ?? [],
		endedAt,
	);
	const questionStats = quizSet
		? buildQuestionStats(answers, quizSet.questions)
		: [];
	return (
		<>
			<ScoreboardSection
				sessionId={sessionId}
				scoreboard={buildScoreboard(participants, answers)}
				quizCsv={
					quizSet
						? () =>
								buildQuizResultsCsv(participants, answers, quizSet.questions)
						: undefined
				}
			/>
			{questionStats.length > 0 ? (
				<section className="club-panel rounded-lg p-5">
					<h2 className="mb-3 club-panel-heading">
						{messages.common.results.questionAccuracy}
					</h2>
					<ul className="space-y-2">
						{questionStats.map((stat) => (
							<li
								key={stat.questionId}
								className="rounded-md bg-[var(--club-line)] px-4 py-2.5"
							>
								<div className="flex items-center justify-between gap-3">
									<span className="min-w-0 truncate text-[var(--club-text)]">
										Q{stat.index + 1}. {stat.prompt}
									</span>
									<span className="shrink-0 tabular-nums text-[var(--club-muted)]">
										{fmt(messages.common.results.correctOf, {
											correct: stat.correct,
											answered: stat.answered,
											accuracy: stat.accuracy,
										})}
									</span>
								</div>
								<div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--club-panel-strong)]">
									<div
										className="h-full rounded-full bg-[var(--club-green)]"
										style={{ width: `${stat.accuracy}%` }}
									/>
								</div>
							</li>
						))}
					</ul>
				</section>
			) : null}
		</>
	);
}

/**
 * The ranked board with its CSV export: the quiz's per-question file when
 * `quizCsv` is given, else rank, player and score under the viewer's headers.
 */
function ScoreboardSection({
	sessionId,
	scoreboard,
	quizCsv,
}: {
	sessionId: string;
	scoreboard: ReturnType<typeof buildScoreboard>;
	quizCsv?: () => string;
}) {
	const messages = useMessages();
	if (scoreboard.length === 0) {
		return (
			<section className="club-panel rounded-lg p-5 text-[var(--club-muted)]">
				{messages.common.results.noScores}
			</section>
		);
	}
	return (
		<section className="club-panel rounded-lg p-5">
			<div className="mb-3 flex items-center justify-between">
				<h2 className="club-panel-heading">
					{messages.common.results.scoreboard}
				</h2>
				<button
					type="button"
					className="inline-flex items-center gap-2 rounded-md club-btn-outline px-3 py-1.5 text-sm font-bold text-[var(--club-text)] hover:bg-[var(--club-line)]"
					onClick={() => {
						if (quizCsv) {
							downloadCsv(`quiz-results-${sessionId.slice(-6)}.csv`, quizCsv());
						} else {
							downloadCsv(
								`results-${sessionId.slice(-6)}.csv`,
								toCsv([
									[
										messages.common.results.rank,
										messages.common.participants.player,
										messages.common.results.score,
									],
									...scoreboard.map((entry, index) => [
										index + 1,
										entry.displayName,
										entry.score,
									]),
								]),
							);
						}
					}}
				>
					<Download className="h-4 w-4" />
					{messages.common.results.exportCsv}
				</button>
			</div>
			<ol className="space-y-2">
				{scoreboard.map((entry, index) => (
					<li
						key={entry.participantId}
						className="flex items-center justify-between rounded-md bg-[var(--club-line)] px-4 py-2.5"
					>
						<span className="flex min-w-0 items-center gap-2 font-bold text-[var(--club-text)]">
							<span className="tabular-nums">{index + 1}.</span>
							<Avatar
								name={entry.displayName}
								avatar={entry.avatar}
								hue={entry.hue}
								size={24}
							/>
							<span className="truncate">{entry.displayName}</span>
						</span>
						<span className="tabular-nums text-[var(--club-muted)]">
							{fmt(messages.common.results.points, { count: entry.score })}
						</span>
					</li>
				))}
			</ol>
		</section>
	);
}
