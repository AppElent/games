import { gameArt } from "@arcadeclub/core/game-art";
import { fmt } from "@arcadeclub/core/i18n/format";
import { siteAddress } from "@arcadeclub/core/reactions";
import { Show } from "@clerk/react";
import { Link } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { authPageHref } from "#/lib/auth";
import { authConfig } from "#/lib/auth-config";
import { useGuestHosting } from "#/lib/games/use-guest-hosting";
import { useMessages } from "#/lib/i18n";
import { useSiteOrigin } from "#/lib/site-origin";

export type PartyGame = "hitster" | "beat-the-clock";

const SETTINGS = {
	hitster: "/hitster/new",
	"beat-the-clock": "/beat-the-clock/new",
} as const;

const HUE = { hitster: "pink", "beat-the-clock": "amber" } as const;

const primary =
	"inline-flex min-h-12 flex-1 items-center justify-center rounded-full bg-[var(--club-cyan)] px-5 font-extrabold text-[var(--club-on-accent)] no-underline sm:min-h-[52px] sm:flex-none";
const secondary =
	"club-btn-outline inline-flex min-h-12 flex-1 items-center justify-center rounded-full px-5 font-bold text-[var(--club-text)] no-underline sm:flex-none";

/**
 * A party game's public page (APP-1234): what it is, how a night goes, how to
 * put it on a TV, and Host a room. It follows the app theme.
 */
export function PartyLanding({ game }: { game: PartyGame }) {
	const messages = useMessages();
	const landing = messages.party.landing;
	const title = messages.catalog[game].title;
	const text = game === "hitster" ? landing.hitster : landing.beatTheClock;
	const facts =
		game === "hitster"
			? [landing.hitster.players, landing.hitster.length, landing.free]
			: [
					landing.beatTheClock.players,
					landing.beatTheClock.length,
					landing.beatTheClock.needs,
				];
	const steps = [text.steps.one, text.steps.two, text.steps.three];
	const settings = SETTINGS[game];

	return (
		<main
			className="mx-auto flex w-full max-w-[1120px] flex-col gap-8 px-4 pt-5 pb-12 sm:gap-14 sm:px-8 sm:pt-8"
			style={{ "--game-hue": `var(--club-${HUE[game]})` } as CSSProperties}
		>
			<section className="grid items-center gap-4 md:grid-cols-[1fr_360px] md:gap-14">
				<div className="flex flex-col gap-3 sm:gap-4">
					<div className="flex items-center gap-4">
						<ArtTile
							game={game}
							className="flex size-[72px] rounded-2xl md:hidden"
						/>
						<div>
							<p className="text-xs font-extrabold uppercase tracking-[0.12em] text-[var(--game-hue)] sm:text-[13px]">
								{game === "hitster" ? landing.eyebrow : landing.eyebrowTeams}
							</p>
							<h1 className="club-title mt-1 text-[32px] font-bold leading-none tracking-tight text-[var(--club-text)] sm:text-[64px]">
								{title}
							</h1>
						</div>
					</div>
					<p className="max-w-[560px] text-base leading-snug text-[var(--club-muted)] sm:text-xl">
						{text.pitch}
					</p>
					<ul className="flex flex-wrap gap-2">
						{facts.map((fact) => (
							<li
								key={fact}
								className="rounded-full bg-[var(--club-surface-hover)] px-2.5 py-1 text-xs font-bold text-[var(--club-muted)]"
							>
								{fact}
							</li>
						))}
					</ul>
					{/* A signed-in player came to host; a guest most likely came to join. */}
					<div className="mt-1 flex gap-3 sm:mt-3">
						<Show when="signed-in">
							<Link to={settings} className={primary}>
								{landing.hostRoom}
							</Link>
							<Link to="/join" className={secondary}>
								{landing.joinWithCode}
							</Link>
						</Show>
						<Show when="signed-out">
							<Link to="/join" className={primary}>
								{landing.joinWithCode}
							</Link>
							<GuestHostAction game={game} />
						</Show>
					</div>
				</div>
				<ArtTile
					game={game}
					className="hidden size-[360px] rounded-[32px] md:flex"
				/>
			</section>

			<section className="flex flex-col gap-3 sm:gap-[18px]">
				<div className="flex items-baseline justify-between gap-3">
					<h2 className="club-title text-xl font-bold text-[var(--club-text)] sm:text-[28px]">
						{landing.howItWorks}
					</h2>
					<a
						href="#how-to-play"
						className="text-sm font-bold text-[var(--club-cyan)]"
					>
						{landing.howToPlay}
					</a>
				</div>
				<ol className="grid gap-2 sm:gap-4 md:grid-cols-3">
					{steps.map((step, index) => (
						<li
							key={step.title}
							className="grid grid-cols-[28px_1fr] gap-x-3 rounded-[18px] border border-[var(--club-line)] bg-[var(--club-surface)] p-3 sm:flex sm:flex-col sm:gap-2.5 sm:p-4"
						>
							<span
								aria-hidden="true"
								className="row-span-2 flex size-7 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--game-hue)_16%,transparent)] font-display text-sm font-extrabold text-[var(--game-hue)] sm:size-9 sm:text-[17px]"
							>
								{index + 1}
							</span>
							<h3 className="club-title text-[15px] font-bold text-[var(--club-text)] sm:text-xl">
								{step.title}
							</h3>
							<p className="text-sm leading-snug text-[var(--club-muted)] sm:text-base">
								{step.body}
							</p>
						</li>
					))}
				</ol>
			</section>

			<TvTeaser game={game} />

			<HowToPlay game={game} />

			<p className="border-t border-[var(--club-line)] pt-6 text-[15px] text-[var(--club-muted)]">
				{landing.alsoInApp}
			</p>
		</main>
	);
}

/**
 * A guest hosts a party room too (APP-1285); at the hourly cap on guest rooms
 * they are asked to sign in instead, back to the room settings afterwards.
 */
function GuestHostAction({ game }: { game: PartyGame }) {
	const landing = useMessages().party.landing;
	const settings = SETTINGS[game];
	if (useGuestHosting(game, false) === "full") {
		return (
			<a
				href={authPageHref(authConfig.paths.signIn, settings)}
				className={secondary}
			>
				{landing.signInToHostNow}
			</a>
		);
	}
	return (
		<Link to={settings} className={secondary}>
			{landing.hostRoom}
		</Link>
	);
}

function ArtTile({ game, className }: { game: PartyGame; className: string }) {
	return (
		<span
			aria-hidden="true"
			className={`shrink-0 items-center justify-center overflow-hidden bg-[color-mix(in_srgb,var(--game-hue)_16%,transparent)] ${className}`}
		>
			<img
				alt=""
				className="size-[72%]"
				src={`data:image/svg+xml,${encodeURIComponent(gameArt[game])}`}
			/>
		</span>
	);
}

/** "Better on a big screen": a small always-dark TV and how to open /tv. */
function TvTeaser({ game }: { game: PartyGame }) {
	const messages = useMessages();
	const landing = messages.party.landing;
	const tvAddress = siteAddress(useSiteOrigin(), "/tv");
	const hitster = game === "hitster";
	return (
		<section className="grid items-center gap-5 rounded-[18px] border border-[var(--club-line)] bg-[var(--club-surface)] p-5 sm:p-7 md:grid-cols-2 md:gap-8">
			<div
				aria-hidden="true"
				className="relative flex aspect-video flex-col items-center justify-center gap-2 rounded-2xl border-[6px] border-[#1e2436] bg-[#080a12] text-[#f8fafc]"
			>
				<span className="absolute top-2.5 left-3 rounded-full border border-[#3a4560] px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#aab6cc]">
					{landing.sampleTv}
				</span>
				<span
					className="text-[13px] font-extrabold uppercase tracking-[0.12em]"
					style={{ color: hitster ? "#f472b6" : "#fbbf24" }}
				>
					{messages.catalog[game].title}
				</span>
				<span className="font-display text-[44px] font-extrabold leading-none tracking-[8px] tabular-nums">
					{hitster ? "K7Q 4MR" : "0:17"}
				</span>
				<span className="text-[13px] font-semibold text-[#aab6cc]">
					{hitster ? landing.scanToJoin : landing.beatTheClock.sampleDescribing}
				</span>
			</div>
			<div className="flex flex-col gap-2.5">
				<p className="text-xs font-extrabold uppercase tracking-[0.12em] text-[var(--club-cyan)]">
					{landing.tvTitle}
				</p>
				<h2 className="club-title text-xl font-bold text-[var(--club-text)] sm:text-[28px]">
					{hitster ? landing.tvHeadingTimeline : landing.tvHeadingClock}
				</h2>
				<p className="text-[17px] leading-snug text-[var(--club-muted)]">
					{hitster
						? fmt(landing.tvBodyTimeline, { address: tvAddress })
						: landing.tvBodyClock}
				</p>
				{hitster ? (
					<Link
						to="/tv"
						className="inline-flex min-h-11 items-center self-start font-bold text-[var(--club-cyan)]"
					>
						{landing.howTvWorks}
					</Link>
				) : null}
			</div>
		</section>
	);
}

/** The rules, where How to play points: the game's own rule text. */
function HowToPlay({ game }: { game: PartyGame }) {
	const messages = useMessages();
	const rules = messages.games.hitster.bits.rules;
	const items =
		game === "hitster"
			? [
					[rules.listenTogetherHeading, rules.listenTogetherBody],
					[rules.placeInTimeHeading, rules.placeInTimeBodySolo],
					[
						rules.revealScoreHeading,
						fmt(rules.revealScoreBodySolo, { target: 10 }),
					],
				].map(([heading, body]) => `${heading}: ${body}`)
			: messages.games.beatTheClock.howTo;
	return (
		<section id="how-to-play" className="scroll-mt-20">
			<h2 className="club-title mb-3 text-xl font-bold text-[var(--club-text)] sm:text-[28px]">
				{messages.party.landing.howToPlay}
			</h2>
			<ol className="flex list-decimal flex-col gap-2 pl-5 text-[var(--club-muted)]">
				{items.map((item) => (
					<li key={item}>{item}</li>
				))}
			</ol>
		</section>
	);
}
