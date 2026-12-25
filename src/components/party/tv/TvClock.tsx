/**
 * Beat the Clock on the TV: teams, the running clock, how many words the team
 * has, the scores. The TV reads the watcher's bundle, which never carries the
 * words, so it cannot show them.
 */

import { rankedTeams, secondsLeft } from "@arcadeclub/core/beat-the-clock";
import { clockView } from "@arcadeclub/core/beat-the-clock-view";
import { fmt } from "@arcadeclub/core/i18n/format";
import {
	clockCountdownEnd,
	clockSoundState,
} from "@arcadeclub/core/party-sound";
import { tvName } from "@arcadeclub/core/reactions";
import { useQuery } from "convex/react";
import { Pause } from "lucide-react";
import type { CSSProperties } from "react";
import { serverClock } from "#/lib/games/use-presence-now";
import { useMessages } from "#/lib/i18n";
import { useCountdownSound, useSoundCues } from "#/lib/sound";
import { useNow } from "#/lib/use-now";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { ClockBundle } from "../../beat-the-clock/use-clock-room";
import { RoomAvatar } from "../RoomAvatar";
import {
	TvClosed,
	TvFrame,
	TvLoading,
	TvLobby,
	TvPlayer,
	tvSize,
} from "./TvParts";
import { ON_TV } from "./use-screen-heartbeat";

/** Each team's colour on the TV, by team index. */
const TEAM_HUES = [
	"var(--club-violet)",
	"var(--club-amber)",
	"var(--club-cyan)",
	"var(--club-pink)",
];
const teamHue = (team: number | undefined) =>
	TEAM_HUES[(team ?? 0) % TEAM_HUES.length];

/** The ring's circumference: r = 180 in a 400-unit box. */
const RING = 2 * Math.PI * 180;
/** From this many seconds the clock turns to the danger colour. */
const LAST_SECONDS = 5;

export function TvClock({
	sessionId,
	code,
	wakeRefused,
}: {
	sessionId: Id<"gameSessions">;
	code: string;
	wakeRefused: boolean;
}) {
	const bundle = useQuery(api.beatTheClock.getBundle, { sessionId });
	if (bundle === undefined) return <TvLoading code={code} />;
	if (bundle === null || bundle.session.status === "cancelled") {
		return <TvClosed />;
	}
	return (
		<TvFrame
			sessionId={sessionId}
			joinCode={bundle.session.joinCode}
			participants={bundle.participants}
			hue="amber"
			lobby={bundle.state.phase === "lobby"}
		>
			<ClockScreen bundle={bundle} wakeRefused={wakeRefused} />
		</TvFrame>
	);
}

function ClockScreen({
	bundle,
	wakeRefused,
}: {
	bundle: ClockBundle;
	wakeRefused: boolean;
}) {
	const messages = useMessages();
	const copy = messages.party.tv.clock;
	const teams = messages.games.beatTheClock.teams;
	const { state, session } = bundle;
	const timed =
		state.phase === "describing" ||
		state.phase === "timeUp" ||
		state.phase === "checking" ||
		state.phase === "score";
	const now = useNow(250, timed && !state.paused, serverClock.now);
	const view = clockView(
		state,
		bundle.participants,
		null,
		session.hostParticipantId,
		now,
	);
	useSoundCues(clockSoundState(state, null), ON_TV);
	useCountdownSound(clockCountdownEnd(state), ON_TV, serverClock.now);
	const name = (id: string | undefined) => tvName(view.name(id));
	const host = name(session.hostParticipantId);
	const teamName = (team: number | undefined) => teams[team ?? 0] ?? "";
	const kicker = fmt(copy.turn, {
		turn: Math.max(1, state.turnNumber),
		target: state.target,
	});

	if (view.screen === "lobby") {
		const columns = Array.from({ length: state.teamCount }, (_, t) => t);
		// A kicked or departed player can linger on a team until the next change.
		const present = new Set(view.players.map((p) => p._id));
		return (
			<TvLobby
				game="beat-the-clock"
				kicker={messages.catalog["beat-the-clock"].title}
				title={copy.pickingTeams}
				session={session}
				hostName={host}
				playerCount={view.players.length}
				wakeRefused={wakeRefused}
			>
				<div
					className="grid"
					style={{
						gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`,
						gap: tvSize(0.75),
					}}
				>
					{columns.map((team) => (
						<TeamColumn
							key={team}
							team={team}
							label={teamName(team)}
							names={view
								.teamMembers(team)
								.filter((id) => present.has(id))
								.map(name)}
						/>
					))}
				</div>
				{view.unassigned.length > 0 ? (
					<ul className="flex flex-wrap" style={{ gap: tvSize(0.75) }}>
						{view.unassigned.map((p) => (
							<li key={p._id}>
								<TvPlayer
									name={tvName(p.displayName)}
									size={1.75}
									className="tv-caption tv-muted"
								/>
							</li>
						))}
					</ul>
				) : null}
			</TvLobby>
		);
	}

	if (view.screen === "finished") {
		const ranked = rankedTeams(state);
		const tied = state.winners.length > 1;
		const winner = state.winners[0];
		const title = tied
			? fmt(messages.games.beatTheClock.winner.tieTitle, {
					score: ranked[0]?.score ?? 0,
				})
			: fmt(copy.winner, {
					team: teamName(winner),
					score: state.scores[winner ?? 0] ?? 0,
				});
		return (
			<>
				<header className="tv-head">
					<span className="tv-kicker">{copy.gameOver}</span>
				</header>
				<div
					className="flex flex-1 flex-col items-center justify-center text-center"
					style={{ gap: tvSize(1.25) }}
				>
					<h1
						className="tv-display"
						style={tied ? undefined : { color: teamHue(winner) }}
					>
						{title}
					</h1>
					<Scores ranked={ranked} teamName={teamName} />
					<p className="tv-body tv-muted">
						{fmt(messages.party.tv.waitingForNewGame, { name: host })}
					</p>
				</div>
			</>
		);
	}

	const playing = view.playingTeam;
	const describer = name(view.turn?.describerId);
	const scores = (
		<Scores
			ranked={rankedTeams(state)}
			teamName={teamName}
			highlight={playing}
		/>
	);

	if (view.screen === "check") {
		return (
			<>
				<TurnHead kicker={kicker} paused={state.paused} />
				<Centre>
					<h1 className="tv-display">
						{fmt(copy.checking, {
							team: refereeTeams(view.otherTeams, teamName),
						})}
					</h1>
					<Guessed ticks={view.turn?.ticks ?? []} hue={teamHue(playing)} />
					{scores}
				</Centre>
			</>
		);
	}

	if (view.screen === "score" || view.screen === "tie") {
		const next = view.upcoming;
		return (
			<>
				<TurnHead kicker={kicker} paused={state.paused} />
				<Centre>
					<span className="tv-title tv-muted">{copy.score}</span>
					{scores}
					{next ? (
						<p className="tv-body">
							{fmt(copy.getReady, {
								name: name(next.describerId),
								team: teamName(next.team),
							})}
						</p>
					) : null}
				</Centre>
			</>
		);
	}

	if (state.phase === "ready") {
		return (
			<>
				<TurnHead kicker={kicker} paused={state.paused} />
				<Centre>
					<RoomAvatar name={describer} size={tvSize(6.25)} ring />
					<h1 className="tv-display" style={{ color: teamHue(playing) }}>
						{fmt(copy.getReady, { name: describer, team: teamName(playing) })}
					</h1>
					{scores}
				</Centre>
			</>
		);
	}

	// describing or timeUp: the clock runs. The words stay on the phones. Once
	// time is up the deadline is the describer's grace to send the ticks in,
	// which the room never sees as a countdown.
	const timeUp = state.phase === "timeUp";
	const seconds = timeUp ? 0 : secondsLeft(state, now);
	const danger = timeUp || seconds <= LAST_SECONDS;
	const ringHue = danger ? "var(--club-danger)" : teamHue(playing);
	const fraction = state.turnSeconds > 0 ? seconds / state.turnSeconds : 0;
	return (
		<>
			<TurnHead kicker={kicker} paused={state.paused} />
			<div
				className="grid flex-1 items-center"
				style={{ gridTemplateColumns: `${tvSize(15)} 1fr`, gap: tvSize(2.25) }}
			>
				<div
					className="relative"
					style={{ width: tvSize(15), height: tvSize(15) }}
					role="timer"
					aria-live="off"
				>
					<svg
						viewBox="0 0 400 400"
						className="h-full w-full -rotate-90"
						aria-hidden="true"
					>
						<circle
							cx="200"
							cy="200"
							r="180"
							fill="none"
							stroke="var(--club-line-strong)"
							strokeWidth="24"
						/>
						<circle
							cx="200"
							cy="200"
							r="180"
							fill="none"
							stroke={ringHue}
							strokeWidth="24"
							strokeLinecap="round"
							strokeDasharray={RING}
							strokeDashoffset={RING * (1 - Math.min(1, Math.max(0, fraction)))}
							style={{ transition: "stroke-dashoffset 250ms linear" }}
						/>
					</svg>
					<span
						className="tv-num absolute inset-0 flex items-center justify-center text-center font-extrabold"
						style={{
							fontSize: timeUp ? tvSize(2.25) : tvSize(5),
							color: danger ? "var(--club-danger)" : undefined,
						}}
					>
						{timeUp ? messages.games.beatTheClock.timer.up : seconds}
					</span>
				</div>
				<section
					className="flex min-w-0 flex-col"
					style={{ gap: tvSize(0.875) }}
				>
					<span className="flex items-center" style={{ gap: tvSize(0.55) }}>
						<RoomAvatar name={describer} size={tvSize(2.25)} ring />
						<span className="tv-title">
							{fmt(timeUp ? copy.timeUp : copy.describes, {
								name: describer,
								team: teamName(playing),
							})}
						</span>
					</span>
					<Guessed ticks={view.turn?.ticks ?? []} hue={teamHue(playing)} />
					{danger && !timeUp ? (
						<span
							className="tv-chip self-start"
							style={{ "--chip-hue": "var(--club-danger)" } as CSSProperties}
						>
							{copy.lastSeconds}
						</span>
					) : null}
					{view.otherTeams.length > 0 ? (
						<p className="tv-body tv-muted">
							{fmt(copy.refereeing, {
								team: refereeTeams(view.otherTeams, teamName),
							})}
						</p>
					) : null}
					{scores}
				</section>
			</div>
		</>
	);
}

function refereeTeams(
	teams: readonly number[],
	teamName: (team: number) => string,
) {
	return teams.map(teamName).join(" & ");
}

function TurnHead({ kicker, paused }: { kicker: string; paused: boolean }) {
	const copy = useMessages().party.tv.clock;
	return (
		<header className="tv-head">
			<span className="tv-kicker">{kicker}</span>
			{paused ? (
				<span className="tv-chip">
					<Pause
						aria-hidden="true"
						style={{ width: tvSize(0.95), height: tvSize(0.95) }}
					/>
					{copy.paused}
				</span>
			) : null}
		</header>
	);
}

function Centre({ children }: { children: React.ReactNode }) {
	return (
		<div
			className="flex flex-1 flex-col items-center justify-center text-center"
			style={{ gap: tvSize(1.1) }}
		>
			{children}
		</div>
	);
}

function Guessed({ ticks, hue }: { ticks: readonly boolean[]; hue: string }) {
	const copy = useMessages().party.tv.clock;
	const count = ticks.filter(Boolean).length;
	return (
		<span className="flex items-center" style={{ gap: tvSize(0.75) }}>
			<span className="tv-title tv-num">{fmt(copy.guessed, { count })}</span>
			<span className="flex" style={{ gap: tvSize(0.3) }} aria-hidden="true">
				{ticks.map((ticked, index) => (
					<span
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed five slots
						key={index}
						className="rounded-full"
						style={{
							width: tvSize(0.75),
							height: tvSize(0.75),
							background: ticked ? hue : "var(--club-line-strong)",
						}}
					/>
				))}
			</span>
		</span>
	);
}

function Scores({
	ranked,
	teamName,
	highlight,
}: {
	ranked: { team: number; score: number }[];
	teamName: (team: number) => string;
	highlight?: number;
}) {
	return (
		<ol className="flex flex-wrap" style={{ gap: tvSize(0.75) }}>
			{ranked.map(({ team, score }) => (
				<li
					key={team}
					className="tv-card flex items-center"
					data-current={team === highlight}
					style={{
						gap: tvSize(0.55),
						padding: `${tvSize(0.4)} ${tvSize(0.8)}`,
						borderColor: team === highlight ? teamHue(team) : undefined,
					}}
				>
					<span
						className="rounded-full"
						aria-hidden="true"
						style={{
							width: tvSize(0.6),
							height: tvSize(0.6),
							background: teamHue(team),
						}}
					/>
					<span className="tv-body">{teamName(team)}</span>
					<span className="tv-title tv-num">{score}</span>
				</li>
			))}
		</ol>
	);
}

function TeamColumn({
	team,
	label,
	names,
}: {
	team: number;
	label: string;
	names: string[];
}) {
	return (
		<section
			className="tv-card flex min-w-0 flex-col"
			style={{
				gap: tvSize(0.5),
				borderColor: teamHue(team),
				padding: tvSize(0.75),
			}}
		>
			<span className="tv-body font-extrabold" style={{ color: teamHue(team) }}>
				{label}
			</span>
			<ul className="flex flex-col" style={{ gap: tvSize(0.4) }}>
				{names.map((name, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: two players may share a name
					<li key={`${name}-${index}`} className="min-w-0">
						<TvPlayer name={name} size={1.5} className="tv-caption" />
					</li>
				))}
			</ul>
		</section>
	);
}
