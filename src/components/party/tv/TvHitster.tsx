/**
 * Music Timeline on the TV: lobby, the turn (the active player's public
 * timeline and where they locked in), the reveal and game over. It reads the
 * watcher's bundle, which never carries the song before the reveal.
 */
import {
	getHitsterModeConfig,
	hitsterTimelineFor,
} from "@arcadeclub/core/hitster";
import {
	getHitsterCard,
	type HitsterCard,
} from "@arcadeclub/core/hitster-packs";
import { fmt } from "@arcadeclub/core/i18n/format";
import { isRemovedParticipant } from "@arcadeclub/core/sessions";
import { useQuery } from "convex/react";
import { Check, Plus, X } from "lucide-react";
import type { CSSProperties } from "react";
import { useMessages } from "#/lib/i18n";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
	type HitsterBundle,
	type HitsterState,
	resolveTimelineCards,
} from "../../hitster/HitsterBits";
import { RoomAvatar } from "../RoomAvatar";
import {
	TvClosed,
	TvFrame,
	TvLoading,
	TvLobby,
	TvPlayer,
	TvRoster,
	tvNameOf,
	tvPlayers,
	tvSize,
} from "./TvParts";

export function TvHitster({
	sessionId,
	code,
	wakeRefused,
}: {
	sessionId: Id<"gameSessions">;
	code: string;
	wakeRefused: boolean;
}) {
	const bundle = useQuery(api.hitster.getBundle, { sessionId });
	if (bundle === undefined) return <TvLoading code={code} />;
	if (bundle === null || bundle.session.status === "cancelled") {
		return <TvClosed />;
	}
	return (
		<TvFrame
			sessionId={sessionId}
			joinCode={bundle.session.joinCode}
			participants={bundle.participants}
			hue="pink"
			corner={bundle.state !== null && bundle.state.phase !== "lobby"}
		>
			<HitsterScreen bundle={bundle} wakeRefused={wakeRefused} />
		</TvFrame>
	);
}

function HitsterScreen({
	bundle,
	wakeRefused,
}: {
	bundle: HitsterBundle;
	wakeRefused: boolean;
}) {
	const messages = useMessages();
	const { state, session, participants } = bundle;
	const hostName = tvNameOf(participants, session.hostParticipantId);
	if (!state || state.phase === "lobby") {
		const names = tvPlayers(participants).map((p) =>
			tvNameOf(participants, p._id),
		);
		return (
			<TvLobby
				game="hitster"
				kicker={messages.catalog.hitster.title}
				title={
					state
						? fmt(messages.party.web.lobbyTitle, {
								mode: messages.games.hitster.modes[state.mode].label,
								target: state.targetCards,
							})
						: messages.catalog.hitster.title
				}
				session={session}
				hostName={hostName}
				playerCount={names.length}
				wakeRefused={wakeRefused}
			>
				<TvRoster names={names} />
			</TvLobby>
		);
	}
	if (state.phase === "nowPlaying")
		return <Turn bundle={bundle} state={state} />;
	if (state.phase === "reveal") return <Reveal bundle={bundle} state={state} />;
	return <GameOver bundle={bundle} state={state} />;
}

type ScreenProps = { bundle: HitsterBundle; state: HitsterState };

function timelineOf(state: HitsterState, participantId: string | undefined) {
	const timeline = hitsterTimelineFor(state, participantId);
	return resolveTimelineCards(state, timeline?.cardIds ?? []);
}

/** Players still in the game, most cards first. */
function standings({ bundle, state }: ScreenProps) {
	return state.timelines
		.filter(
			(timeline) =>
				timeline.participantId !== undefined &&
				!isRemovedParticipant(bundle.participants, timeline.participantId),
		)
		.map((timeline) => ({
			id: timeline.participantId as string,
			name: tvNameOf(bundle.participants, timeline.participantId),
			cards: timeline.cardIds.length,
		}))
		.sort((a, b) => b.cards - a.cards);
}

function YearCard({ card, dense }: { card: HitsterCard; dense: boolean }) {
	return (
		<div className="tv-ycard" data-dense={dense}>
			<b style={dense ? { fontSize: tvSize(1.25) } : undefined}>
				{card.releaseYear}
			</b>
			<span className="tv-caption tv-muted w-full truncate">{card.title}</span>
		</div>
	);
}

function TurnHeader({
	kicker,
	name,
	headline,
	aside,
}: {
	kicker: string;
	name: string;
	headline: string;
	aside?: React.ReactNode;
}) {
	return (
		<header className="tv-head">
			<span className="flex min-w-0 flex-col" style={{ gap: tvSize(0.2) }}>
				<span className="tv-kicker">{kicker}</span>
				<span className="flex items-center" style={{ gap: tvSize(0.55) }}>
					<RoomAvatar name={name} size={tvSize(2.25)} ring />
					<span className="tv-display truncate">{headline}</span>
				</span>
			</span>
			{aside}
		</header>
	);
}

function Turn({ bundle, state }: ScreenProps) {
	const messages = useMessages();
	const copy = messages.party.tv.hitster;
	const shared = getHitsterModeConfig(state.mode).shared;
	const activeId = state.turnOrder[state.activeIndex];
	const name = tvNameOf(bundle.participants, activeId);
	const host = tvNameOf(bundle.participants, bundle.session.hostParticipantId);
	const cards = timelineOf(state, activeId);
	// The drop is public once locked in; the song stays hidden until the reveal.
	const drop = state.pendingGuess?.dropIndex;
	const dense = cards.length > 6;
	const row: React.ReactNode[] = cards.map((card) => (
		<YearCard key={card.id} card={card} dense={dense} />
	));
	if (drop !== undefined) {
		row.splice(
			Math.min(drop, row.length),
			0,
			<div key="gap" className="tv-gap" data-testid="tv-gap">
				<Plus
					aria-hidden="true"
					style={{ width: tvSize(1.75), height: tvSize(1.75) }}
				/>
			</div>,
		);
	}
	const rows = standings({ bundle, state });
	return (
		<>
			<TurnHeader
				kicker={fmt(copy.round, { round: state.roundNumber })}
				name={name}
				headline={fmt(copy.turn, { name })}
				aside={
					<div
						className="tv-card flex items-center"
						style={{
							gap: tvSize(0.875),
							padding: `${tvSize(0.75)} ${tvSize(1)}`,
						}}
					>
						<span className="tv-eq" aria-hidden="true">
							{[60, 100, 40, 80, 55].map((height) => (
								<span key={height} style={{ height: `${height}%` }} />
							))}
						</span>
						<span className="flex flex-col">
							<span className="tv-body">{copy.mysterySong}</span>
							{state.playbackMode === "hostDevice" ? (
								<span className="tv-caption tv-muted">
									{fmt(copy.playingOn, { name: host })}
								</span>
							) : null}
						</span>
					</div>
				}
			/>
			<div
				className="grid flex-1 items-center"
				style={{
					gridTemplateColumns: shared ? "1fr" : `1fr ${tvSize(13.75)}`,
					gap: tvSize(1.75),
				}}
			>
				<section
					className="flex min-w-0 flex-col"
					style={{ gap: tvSize(0.75) }}
				>
					<span className="tv-body tv-muted">
						{shared
							? fmt(copy.teamTimeline, {
									count: cards.length,
									target: state.targetCards,
								})
							: fmt(copy.timeline, {
									name,
									count: cards.length,
									target: state.targetCards,
								})}
					</span>
					<div
						className="flex min-w-0 items-center"
						style={{ gap: tvSize(0.5) }}
					>
						{row}
					</div>
					<p
						role="status"
						className="tv-body flex items-center"
						style={{ gap: tvSize(0.45) }}
					>
						{drop === undefined ? (
							<span className="tv-spinner text-[var(--tv-hue)]" />
						) : (
							<Check
								aria-hidden="true"
								className="text-[var(--tv-hue)]"
								style={{ width: tvSize(1), height: tvSize(1) }}
							/>
						)}
						{fmt(drop === undefined ? copy.choosing : copy.lockedIn, { name })}
					</p>
				</section>
				{shared ? null : (
					<section
						className="tv-card"
						style={{ padding: `${tvSize(0.75)} ${tvSize(1)}` }}
					>
						<span className="tv-caption tv-muted">
							{fmt(copy.firstTo, { target: state.targetCards })}
						</span>
						<ol>
							{rows.slice(0, 6).map((row) => (
								<li
									key={row.id}
									className="tv-row flex items-center"
									style={{ gap: tvSize(0.55), padding: `${tvSize(0.4)} 0` }}
								>
									<TvPlayer
										name={row.name}
										size={1.75}
										className="tv-body flex-1"
									/>
									<span className="tv-title tv-num">{row.cards}</span>
								</li>
							))}
						</ol>
					</section>
				)}
			</div>
		</>
	);
}

function Reveal({ bundle, state }: ScreenProps) {
	const messages = useMessages();
	const copy = messages.party.tv.hitster;
	const recap = state.lastRecap;
	const card = recap ? getHitsterCard(state.packId, recap.cardId) : undefined;
	if (!recap || !card) return null;
	const name = tvNameOf(bundle.participants, recap.activeParticipantId);
	const cards = timelineOf(state, recap.activeParticipantId);
	const won = cards.some((entry) => entry.id === card.id);
	const right = recap.placementCorrect && !recap.activeRemoved;
	// A missed card shows where it belonged, then leaves with the next round.
	const shown = won
		? cards
		: (() => {
				const at = cards.findIndex(
					(entry) => entry.releaseYear > card.releaseYear,
				);
				const index = at === -1 ? cards.length : at;
				return [...cards.slice(0, index), card, ...cards.slice(index)];
			})();
	const dense = shown.length > 6;
	const order = state.turnOrder.filter(
		(id) => !isRemovedParticipant(bundle.participants, id),
	);
	const next =
		order.length > 0
			? order[(order.indexOf(recap.activeParticipantId) + 1) % order.length]
			: undefined;
	const headline = recap.activeRemoved
		? fmt(messages.games.hitster.bits.recap.activeRemovedLine, { name })
		: fmt(right ? copy.rightSpot : copy.wrongSpot, { name });
	return (
		<>
			<TurnHeader
				kicker={fmt(copy.round, { round: recap.roundNumber })}
				name={name}
				headline={headline}
				aside={
					recap.activeRemoved ? null : (
						<span
							className="tv-chip"
							style={
								{
									"--chip-hue": right
										? "var(--club-green)"
										: "var(--club-danger)",
								} as CSSProperties
							}
						>
							{right ? (
								<Check
									aria-hidden="true"
									style={{ width: tvSize(0.95), height: tvSize(0.95) }}
								/>
							) : (
								<X
									aria-hidden="true"
									style={{ width: tvSize(0.95), height: tvSize(0.95) }}
								/>
							)}
							{won || !right
								? won
									? copy.rightSpotDetail
									: copy.wrongSpotDetail
								: null}
						</span>
					)
				}
			/>
			<div
				className="flex flex-1 flex-col justify-center"
				style={{ gap: tvSize(1.25) }}
			>
				<div
					className="flex items-center justify-center"
					style={{ gap: tvSize(0.5) }}
				>
					{shown.map((entry) =>
						entry.id === card.id ? (
							<div
								// Keyed by round so the flip plays once per reveal.
								key={`${entry.id}-${recap.roundNumber}`}
								className="tv-ycard tv-flip"
								data-big="true"
								data-wrong={!won}
							>
								<b>{entry.releaseYear}</b>
								<span className="tv-body w-full px-[calc(var(--tv-u)*0.5)]">
									{entry.title}
								</span>
								<span className="tv-caption">
									{entry.artistNames.join(", ")}
								</span>
								{won ? null : (
									<span className="tv-caption tv-muted">
										{messages.party.web.belonged}
									</span>
								)}
							</div>
						) : (
							<YearCard key={entry.id} card={entry} dense={dense} />
						),
					)}
				</div>
				<p className="tv-body tv-muted text-center">
					{fmt(copy.nextUp, {
						name,
						count: cards.length,
						target: state.targetCards,
						next: tvNameOf(bundle.participants, next),
					})}
				</p>
			</div>
		</>
	);
}

function GameOver({ bundle, state }: ScreenProps) {
	const messages = useMessages();
	const copy = messages.party.tv.hitster;
	const host = tvNameOf(bundle.participants, bundle.session.hostParticipantId);
	const shared = getHitsterModeConfig(state.mode).shared;
	const rows = standings({ bundle, state });
	const winner =
		rows.find((row) => row.id === state.winnerParticipantId) ?? rows[0];
	const rest = rows.filter((row) => row !== winner);
	return (
		<>
			<header className="tv-head">
				<span className="tv-kicker">{copy.gameOver}</span>
			</header>
			<div
				className="flex flex-1 flex-col items-center justify-center text-center"
				style={{ gap: tvSize(1.25) }}
			>
				{shared ? (
					<h1 className="tv-display">
						{state.coopResult === "won" ? copy.teamWon : copy.teamLost}
					</h1>
				) : winner ? (
					<>
						<RoomAvatar name={winner.name} size={tvSize(6.25)} ring />
						<h1 className="tv-display">
							{fmt(copy.winner, { name: winner.name, count: winner.cards })}
						</h1>
						<ol
							className="flex flex-wrap justify-center"
							style={{ gap: tvSize(1.5) }}
						>
							{rest.map((row, index) => (
								<li
									key={row.id}
									className="tv-body flex items-center"
									style={{ gap: tvSize(0.45) }}
								>
									<span className="tv-title">{index + 2}</span>
									<TvPlayer name={`${row.name} · ${row.cards}`} size={1.75} />
								</li>
							))}
						</ol>
					</>
				) : null}
				<p className="tv-body tv-muted">
					{fmt(messages.party.tv.waitingForNewGame, { name: host })}
				</p>
			</div>
		</>
	);
}
