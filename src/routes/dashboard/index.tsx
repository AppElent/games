import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
	BarChart3,
	ChevronRight,
	FlaskConical,
	ListChecks,
} from "lucide-react";
import { RequireSignedIn } from "#/components/RequireSignedIn";
import { buildGameStats } from "#/lib/games/game-stats";
import { fmt, useI18n, useMessages } from "#/lib/i18n";
import { pageHead } from "#/lib/page-title";
import { api } from "../../../convex/_generated/api";

export const Route = createFileRoute("/dashboard/")({
	component: DashboardPage,
	head: ({ matches }) =>
		pageHead(matches, (m) => m.common.pageTitles.dashboard),
});

function DashboardPage() {
	const messages = useMessages();
	return (
		<RequireSignedIn>
			<main className="club-wrap py-10">
				<p className="club-kicker mb-2">{messages.common.dashboard.kicker}</p>
				<h1 className="club-title mb-2 text-4xl font-bold text-[var(--club-text)]">
					{messages.common.dashboard.heading}
				</h1>
				<p className="mb-6 max-w-2xl text-[var(--club-muted)]">
					{messages.common.dashboard.intro}
				</p>
				<div className="mb-8 flex flex-wrap gap-3">
					<Link
						to="/quiz/sets"
						className="inline-flex items-center gap-2 rounded-md club-btn-outline bg-white/5 px-4 py-2 text-sm font-bold text-[var(--club-text)] no-underline hover:bg-white/10"
					>
						<ListChecks className="h-4 w-4 text-cyan-300" />
						{messages.common.dashboard.quizSets}
					</Link>
					<Link
						to="/workbench"
						className="inline-flex items-center gap-2 rounded-md club-btn-outline bg-white/5 px-4 py-2 text-sm font-bold text-[var(--club-text)] no-underline hover:bg-white/10"
					>
						<FlaskConical className="h-4 w-4 text-emerald-300" />
						{messages.common.dashboard.contentWorkbench}
					</Link>
				</div>
				<Participation />
			</main>
		</RequireSignedIn>
	);
}

type ParticipationRow = NonNullable<
	FunctionReturnType<typeof api.sessions.listParticipation>
>[number];

/** The account's stats and recent games, both from its participation rows. */
function Participation() {
	const rows = useQuery(api.sessions.listParticipation);
	if (!rows?.length) {
		return null;
	}
	return (
		<>
			<PlayerStats rows={rows} />
			<RecentGames rows={rows} />
		</>
	);
}

function PlayerStats({ rows }: { rows: ParticipationRow[] }) {
	const messages = useMessages();
	const stats = buildGameStats(rows);
	return (
		<section className="mb-8">
			<h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[var(--club-muted)]">
				<BarChart3 className="h-4 w-4 text-cyan-300" />
				{messages.common.dashboard.yourStats}
			</h2>
			<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				{stats.slice(0, 4).map((stat) => {
					return (
						<div key={stat.gameType} className="club-panel rounded-lg p-4">
							<p className="text-sm font-bold text-[var(--club-text)]">
								{messages.catalog[stat.gameType].title}
							</p>
							<p className="mt-1 text-2xl font-bold text-[var(--club-text)]">
								{stat.played}
								<span className="ml-1 text-sm font-normal text-[var(--club-muted)]">
									{messages.common.dashboard.played}
								</span>
							</p>
							<p className="text-sm text-[var(--club-muted)]">
								{fmt(messages.common.dashboard.finished, {
									count: stat.completed,
								})}
								{stat.won > 0
									? ` ${fmt(messages.common.dashboard.won, { count: stat.won })}`
									: ""}
							</p>
						</div>
					);
				})}
			</div>
		</section>
	);
}

function RecentGames({ rows }: { rows: ParticipationRow[] }) {
	const { messages, locale } = useI18n();
	// A game called off in its waiting room was never played.
	const recent = rows
		.filter(({ session }) => session.status !== "cancelled")
		.slice(0, 8);
	return (
		<section className="mb-8">
			<h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[var(--club-muted)]">
				{messages.common.dashboard.recentGames}
			</h2>
			<ul className="space-y-2">
				{recent.map(({ session, participant }) => {
					const won = session.winnerParticipantIds?.includes(participant._id);
					return (
						<li key={session._id}>
							<Link
								to="/dashboard/results/$sessionId"
								params={{ sessionId: session._id }}
								className="club-panel flex items-center justify-between gap-3 rounded-lg px-4 py-3 no-underline hover:bg-white/5"
							>
								<div className="min-w-0">
									<p className="truncate font-bold text-[var(--club-text)]">
										{session.title}
									</p>
									<p className="truncate text-sm text-[var(--club-muted)]">
										{messages.catalog[session.gameType].title} —{" "}
										{messages.common.dashboard.status[session.status]}
										{won ? ` ${messages.common.dashboard.youWon}` : ""}
										{" — "}
										{new Date(session._creationTime).toLocaleDateString(locale)}
									</p>
								</div>
								<ChevronRight className="h-4 w-4 shrink-0 text-[var(--club-muted)]" />
							</Link>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
