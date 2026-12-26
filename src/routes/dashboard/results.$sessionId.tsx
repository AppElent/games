import {
	namedRecentPlayers,
	recentGameName,
} from "@arcadeclub/core/profile-text";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { ArrowLeft, Trophy } from "lucide-react";
import { SessionReport } from "#/components/results/SessionReports";
import { fmt, plural, useI18n } from "#/lib/i18n";
import { pageHead } from "#/lib/page-title";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

export const Route = createFileRoute("/dashboard/results/$sessionId")({
	component: SessionResultsPage,
	head: ({ matches }) => pageHead(matches, (m) => m.common.pageTitles.results),
});

function SessionResultsPage() {
	const { sessionId } = Route.useParams();
	const { messages, locale } = useI18n();
	const bundle = useQuery(api.sessions.getBundle, {
		sessionId: sessionId as Id<"gameSessions">,
	});
	const details = useQuery(api.profile.resultDetails, {
		sessionId: sessionId as Id<"gameSessions">,
	});

	if (bundle === undefined || details === undefined) {
		return (
			<main className="club-wrap py-10 text-[var(--club-muted)]">
				{messages.common.results.loadingResults}
			</main>
		);
	}
	if (bundle === null) {
		return (
			<main className="club-wrap py-10 club-error">
				{messages.common.results.sessionNotFound}
			</main>
		);
	}

	if (details === null) {
		return (
			<main className="club-wrap space-y-4 py-10">
				<p className="text-[var(--club-muted)]">
					{messages.common.results.playingAgain}
				</p>
				<Link
					to="/dashboard"
					className="inline-flex items-center gap-2 text-sm text-[var(--club-muted)] no-underline hover:text-[var(--club-text)]"
				>
					<ArrowLeft className="h-4 w-4" />
					{messages.common.results.backToDashboard}
				</Link>
			</main>
		);
	}

	const { session, participants } = bundle;
	// Everyone who played, the computer at a card or dice table too.
	const players = namedRecentPlayers(messages, details.players);
	const winners = players.filter((player) => player.won);
	const durationMinutes =
		session.startedAt && session.endedAt
			? Math.max(1, Math.round((session.endedAt - session.startedAt) / 60000))
			: undefined;

	return (
		<main className="club-wrap space-y-6 py-10">
			<div>
				<Link
					to="/dashboard"
					className="mb-4 inline-flex items-center gap-2 text-sm text-[var(--club-muted)] no-underline hover:text-[var(--club-text)]"
				>
					<ArrowLeft className="h-4 w-4" />
					{messages.common.results.backToDashboard}
				</Link>
				<p className="club-kicker mb-2">{messages.common.results.kicker}</p>
				<h1 className="club-title text-4xl font-bold text-[var(--club-text)]">
					{details.variant
						? recentGameName(messages, session.gameType, details.variant)
						: session.title}
				</h1>
				<p className="mt-2 text-[var(--club-muted)]">
					{messages.catalog[session.gameType].title}
					{durationMinutes
						? ` — ${fmt(messages.common.results.durationMinutes, { count: durationMinutes })}`
						: ""}
					{players.length
						? ` — ${plural(locale, players.length, messages.common.results.participants)}`
						: ""}
				</p>
				{!details.clockTeams && winners.length > 0 ? (
					<p className="mt-2 inline-flex items-center gap-2 rounded-md border border-[var(--club-amber)] bg-[var(--club-amber-dim)] px-3 py-1.5 text-[var(--club-amber)]">
						<Trophy className="h-4 w-4" />
						{fmt(messages.common.results.winnersAnnouncement, {
							names: winners.map((winner) => winner.name).join(", "),
						})}
					</p>
				) : null}
			</div>

			<SessionReport
				session={session}
				participants={participants}
				players={players}
				clockTeams={details.clockTeams}
			/>
		</main>
	);
}
