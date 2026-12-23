import { resolveAvatar } from "@arcadeclub/core/avatars";
import { formatElapsed } from "@arcadeclub/core/elapsed";
import {
	avatarLabel,
	namedRecentPlayers,
	recentGameName,
	recentPlayersLine,
	recentResult,
} from "@arcadeclub/core/profile-text";
import { SUDOKU_DIFFICULTIES } from "@arcadeclub/core/sudoku";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ChevronRight, FlaskConical, ListChecks } from "lucide-react";
import { useState } from "react";
import { Avatar } from "#/components/profile/Avatar";
import { AvatarPicker } from "#/components/profile/AvatarPicker";
import { RequireSignedIn } from "#/components/RequireSignedIn";
import { useAccountName } from "#/lib/games/use-host-session";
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
				<h1 className="club-title mb-6 text-4xl font-bold text-[var(--club-text)]">
					{messages.common.dashboard.heading}
				</h1>
				<MyGames />
				<div className="mt-10 flex flex-wrap gap-3">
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
			</main>
		</RequireSignedIn>
	);
}

type Overview = NonNullable<FunctionReturnType<typeof api.profile.overview>>;

/** The account's avatar, stats and recent games, in two columns when wide. */
function MyGames() {
	const overview = useQuery(api.profile.overview);
	const choice = useQuery(api.profile.get, {});
	const name = useAccountName() ?? "";
	const { messages } = useI18n();
	if (overview === undefined || choice === undefined) {
		return (
			<p className="text-[var(--club-muted)]">{messages.profile.loading}</p>
		);
	}
	if (overview === null) return null;
	return (
		<div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
			<div className="space-y-6">
				<ProfileCard
					name={name}
					since={overview.since}
					avatar={choice.avatar}
					hue={choice.hue}
				/>
				<StatTiles stats={overview.stats} />
				<PerGame stats={overview.stats} />
			</div>
			<RecentGames recent={overview.recent} />
		</div>
	);
}

function ProfileCard({
	name,
	since,
	avatar,
	hue,
}: {
	name: string;
	since: number | null;
	avatar: Parameters<typeof Avatar>[0]["avatar"];
	hue: Parameters<typeof Avatar>[0]["hue"];
}) {
	const { messages, locale } = useI18n();
	const me = messages.profile.me;
	const [picking, setPicking] = useState(false);
	const resolved = resolveAvatar(name, { avatar, hue });
	const sinceLine =
		since === null
			? me.playingSinceToday
			: fmt(me.playingSince, {
					date: new Date(since).toLocaleDateString(locale, {
						month: "long",
						year: "numeric",
					}),
				});
	return (
		<section className="club-panel flex items-center gap-4 rounded-2xl p-5">
			<button
				type="button"
				onClick={() => setPicking(true)}
				aria-label={me.changeAvatar}
				className="rounded-full"
			>
				<Avatar name={name} avatar={avatar} hue={hue} size={72} />
			</button>
			<div className="min-w-0">
				<p className="truncate text-2xl font-bold text-[var(--club-text)]">
					{name}
				</p>
				<p className="text-sm text-[var(--club-muted)]">{sinceLine}</p>
				<button
					type="button"
					onClick={() => setPicking(true)}
					className="mt-1 min-h-11 text-sm font-bold text-[var(--club-cyan)] hover:underline"
				>
					{resolved.motif
						? avatarLabel(me, resolved.hue, resolved.motif)
						: me.chooseAvatar}
				</button>
			</div>
			{picking ? (
				<AvatarPicker
					name={name}
					avatar={avatar ?? null}
					hue={hue ?? null}
					guestId={undefined}
					onClose={() => setPicking(false)}
				/>
			) : null}
		</section>
	);
}

function StatTiles({ stats }: { stats: Overview["stats"] }) {
	const { messages } = useI18n();
	const me = messages.profile.me;
	const tiles = [
		{ label: me.gamesPlayed, value: String(stats.gamesPlayed) },
		{ label: me.wins, value: String(stats.wins) },
		{ label: me.bestStreak, value: String(stats.bestStreak) },
		{
			label: me.playedMost,
			value: stats.playedMost
				? messages.catalog[stats.playedMost].title
				: me.nothingYet,
		},
	];
	return (
		<section>
			<dl className="grid grid-cols-2 gap-3">
				{tiles.map((tile) => (
					<div key={tile.label} className="club-panel rounded-xl p-4">
						<dt className="text-sm text-[var(--club-muted)]">{tile.label}</dt>
						<dd className="mt-1 truncate text-2xl font-bold text-[var(--club-text)]">
							{tile.value}
						</dd>
					</div>
				))}
			</dl>
		</section>
	);
}

/** Played and won per game, with the best Sudoku times and Yatzy score. */
function PerGame({ stats }: { stats: Overview["stats"] }) {
	const { messages } = useI18n();
	const me = messages.profile.me;
	const sudokuTimes = SUDOKU_DIFFICULTIES.flatMap((difficulty) => {
		const seconds = stats.bestSudoku[difficulty];
		return seconds === undefined
			? []
			: [
					`${messages.games.sudoku.difficulty[difficulty]} ${formatElapsed(seconds)}`,
				];
	});
	if (stats.games.length === 0) return null;
	return (
		<section>
			<h2 className="club-panel-heading mb-3">{me.perGame}</h2>
			<ul className="club-panel divide-y divide-[var(--club-line)] rounded-xl">
				{stats.games.map((game) => (
					<li
						key={game.gameType}
						className="flex items-center justify-between gap-3 px-4 py-3"
					>
						<span className="min-w-0 truncate font-bold text-[var(--club-text)]">
							{messages.catalog[game.gameType].title}
						</span>
						<span className="shrink-0 text-sm text-[var(--club-muted)]">
							{fmt(me.playedWon, { played: game.played, won: game.won })}
						</span>
					</li>
				))}
				{sudokuTimes.length > 0 ? (
					<li className="flex items-center justify-between gap-3 px-4 py-3">
						<span className="font-bold text-[var(--club-text)]">
							{me.bestSudoku}
						</span>
						<span className="text-right text-sm text-[var(--club-muted)]">
							{sudokuTimes.join(" · ")}
						</span>
					</li>
				) : null}
				{stats.bestYatzy !== null ? (
					<li className="flex items-center justify-between gap-3 px-4 py-3">
						<span className="font-bold text-[var(--club-text)]">
							{me.bestYatzy}
						</span>
						<span className="text-sm text-[var(--club-muted)]">
							{stats.bestYatzy}
						</span>
					</li>
				) : null}
			</ul>
		</section>
	);
}

function RecentGames({ recent }: { recent: Overview["recent"] }) {
	const { messages, locale } = useI18n();
	const me = messages.profile.me;
	if (recent.length === 0) {
		return (
			<section>
				<h2 className="club-panel-heading mb-3">{me.recentGames}</h2>
				<p className="club-panel rounded-xl px-4 py-6 text-[var(--club-muted)]">
					{me.empty}
				</p>
			</section>
		);
	}
	return (
		<section>
			<h2 className="club-panel-heading mb-3">{me.recentGames}</h2>
			<ul className="space-y-2">
				{recent.map((game) => {
					const players = namedRecentPlayers(messages, game.players);
					return (
						<li key={game.sessionId}>
							<Link
								to="/dashboard/results/$sessionId"
								params={{ sessionId: game.sessionId }}
								className="club-panel flex items-center gap-3 rounded-xl px-4 py-3 no-underline hover:bg-white/5"
							>
								<span className="flex shrink-0 -space-x-2">
									{players.slice(0, 3).map((player, index) => (
										<Avatar
											// biome-ignore lint/suspicious/noArrayIndexKey: a finished game's players never reorder
											key={index}
											name={player.name}
											avatar={player.avatar}
											hue={player.hue}
											size={28}
											className="ring-2 ring-[var(--club-surface)]"
										/>
									))}
								</span>
								<span className="min-w-0 flex-1">
									<span className="block truncate font-bold text-[var(--club-text)]">
										{recentGameName(messages, game.gameType, game.variant)}
									</span>
									<span className="block truncate text-sm text-[var(--club-muted)]">
										{recentPlayersLine(me, locale, players, game.otherPlayers)}
										{" · "}
										{new Date(game.endedAt).toLocaleDateString(locale, {
											day: "numeric",
											month: "long",
										})}
									</span>
								</span>
								<span className="shrink-0 text-sm font-bold text-[var(--club-text)]">
									{recentResult(me, game.result, game.seconds)}
								</span>
								<ChevronRight className="h-4 w-4 shrink-0 text-[var(--club-muted)]" />
							</Link>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
