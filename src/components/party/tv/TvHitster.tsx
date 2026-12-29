/**
 * Music Timeline on the TV: lobby, the turn (the active player's public
 * timeline and the gap they are on, then where they locked in), the reveal
 * and game over. It reads the watcher's bundle, which never carries the song
 * before the reveal.
 */
import {
	getHitsterModeConfig,
	hitsterTimelineFor,
	hitsterWatchedGap,
} from "@arcadeclub/core/hitster";
import {
	getHitsterCard,
	type HitsterCard,
} from "@arcadeclub/core/hitster-packs";
import { nextHitsterSeat } from "@arcadeclub/core/hitster-round";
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

import {
	TvAvatar,
	TvClosed,
	TvFrame,
	TvLoading,
	TvLobby,
	type TvParticipant,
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
			lobby={bundle.state === null || bundle.state.phase === "lobby"}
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
		const players = tvPlayers(participants);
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
				playerCount={players.length}
				wakeRefused={wakeRefused}
			>
				<TvRoster players={players} />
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
			player: bundle.participants.find((p) => p._id === timeline.participantId),
			name: tvNameOf(bundle.participants, timeline.participantId),
			cards: timeline.cardIds.length,
		}))
		.sort((a, b) => b.cards - a.cards);
}

/** The space between two year cards, in TV units. */
const CARD_GAP = 0.5;
/** A year card's full width, in TV units; it is 1.25 times as tall. */
const CARD_WIDTH = 6.25;
const CARD_RATIO = 1.25;
/** Below this width a card shows only its year: a title would be a few letters. */
const TITLED_WIDTH = 4.25;
/** The room each screen gives its timeline at 1920×1080, in TV units. */
const TURN_ROOM = { height: 19, width: 55.5, besideStandings: 40 };
const REVEAL_ROOM = { height: 21, width: 55.5 };
/** Width held back from every row, in TV units, for sub-pixel rounding. */
const ROUNDING_ROOM = 0.1;
/** The revealed card, which keeps its size whatever the timeline's length. */
const BIG_CARD = { width: 9.4, height: 10.6 };

/**
 * The year-card width, in TV units, at which `cards` cards fit a box `width`
 * by `height` units. The row may also hold the drop gap (`gapShare` set; it is
 * counted as a whole card, which it never exceeds) or the revealed card (`big`,
 * which keeps its size). A short timeline gets full-size cards.
 */
export function timelineCardWidth(box: {
	cards: number;
	width: number;
	height: number;
	gapShare?: number;
	big?: { width: number; height: number };
}) {
	if (timelineFits(box, CARD_WIDTH)) {
		return CARD_WIDTH;
	}
	let low = 1;
	let high = CARD_WIDTH;
	for (let step = 0; step < 30; step += 1) {
		const mid = (low + high) / 2;
		if (timelineFits(box, mid)) low = mid;
		else high = mid;
	}
	return low;
}

/**
 * Whether the timeline fits at card width `w`, however it wraps: the big card
 * counts as the whole slots it covers, and a row may waste all but one of them
 * where it does not fit at a row's end.
 */
export function timelineRows(
	{
		cards,
		width,
		gapShare = 0,
		big,
	}: {
		cards: number;
		width: number;
		gapShare?: number;
		big?: { width: number };
	},
	w: number,
) {
	const slot = w + CARD_GAP;
	const perRow = Math.floor((width + CARD_GAP) / slot);
	const bigSlots = big ? Math.ceil((big.width + CARD_GAP) / slot) : 0;
	if (perRow < 1 || bigSlots > perRow) return Number.POSITIVE_INFINITY;
	const slots = cards + (gapShare > 0 ? 1 : 0) + bigSlots;
	const waste = bigSlots > 0 ? bigSlots - 1 : 0;
	return Math.ceil((slots + waste) / perRow);
}

function timelineFits(box: Parameters<typeof timelineCardWidth>[0], w: number) {
	// A little under the box's width, so sub-pixel rounding never wraps a card.
	const rows = timelineRows({ ...box, width: box.width - ROUNDING_ROOM }, w);
	if (!Number.isFinite(rows)) return false;
	const cardHeight = w * CARD_RATIO;
	const tall = box.big ? Math.max(box.big.height, cardHeight) : cardHeight;
	const height = tall + (rows - 1) * (cardHeight + CARD_GAP);
	return height <= box.height;
}

/** The row's style: its card width, for `.tv-ycard` and `.tv-gap`. */
function cardRowStyle(cardWidth: number) {
	return {
		gap: tvSize(CARD_GAP),
		"--yc-w": tvSize(cardWidth),
	} as CSSProperties;
}

function YearCard({ card, titled }: { card: HitsterCard; titled: boolean }) {
	return (
		<div className="tv-ycard">
			<b>{card.releaseYear}</b>
			{titled ? (
				<span className="tv-caption tv-muted w-full truncate">
					{card.title}
				</span>
			) : null}
		</div>
	);
}

function TurnHeader({
	kicker,
	player,
	headline,
	aside,
}: {
	kicker: string;
	player: TvParticipant | undefined;
	headline: string;
	aside?: React.ReactNode;
}) {
	return (
		<header className="tv-head">
			<span className="flex min-w-0 flex-col" style={{ gap: tvSize(0.2) }}>
				<span className="tv-kicker">{kicker}</span>
				<span className="flex items-center" style={{ gap: tvSize(0.55) }}>
					<TvAvatar player={player} size={tvSize(2.25)} ring />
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
	// The gap is public, tentative until locked in; the song stays hidden until the reveal.
	const watched = hitsterWatchedGap(state);
	const drop = watched?.dropIndex;
	const locked = watched?.locked ?? false;
	// A removed player's turn waits for the host to reveal and move on.
	const removed = isRemovedParticipant(bundle.participants, activeId);
	const cardWidth = timelineCardWidth({
		cards: cards.length,
		width: shared ? TURN_ROOM.width : TURN_ROOM.besideStandings,
		height: TURN_ROOM.height,
		gapShare: 0.6,
	});
	const titled = cardWidth >= TITLED_WIDTH;
	const row: React.ReactNode[] = cards.map((card) => (
		<YearCard key={card.id} card={card} titled={titled} />
	));
	if (drop !== undefined) {
		row.splice(
			Math.min(drop, row.length),
			0,
			<div
				key="gap"
				className="tv-gap"
				data-testid="tv-gap"
				data-tentative={locked ? undefined : ""}
			>
				<Plus
					aria-hidden="true"
					style={{
						width: "calc(var(--yc-size) * 0.3)",
						height: "calc(var(--yc-size) * 0.3)",
					}}
				/>
			</div>,
		);
	}
	const rows = standings({ bundle, state });
	return (
		<>
			<TurnHeader
				kicker={fmt(copy.round, { round: state.roundNumber })}
				player={bundle.participants.find((p) => p._id === activeId)}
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
						className="flex min-w-0 flex-wrap items-center"
						style={cardRowStyle(cardWidth)}
					>
						{row}
					</div>
					<p
						role="status"
						className="tv-body flex items-center"
						style={{ gap: tvSize(0.45) }}
					>
						{removed ? null : !locked ? (
							<span className="tv-spinner text-[var(--tv-hue)]" />
						) : (
							<Check
								aria-hidden="true"
								className="text-[var(--tv-hue)]"
								style={{ width: tvSize(1), height: tvSize(1) }}
							/>
						)}
						{removed
							? fmt(messages.games.hitster.bits.recap.activeRemovedLine, {
									name,
								})
							: fmt(locked ? copy.lockedIn : copy.choosing, {
									name,
								})}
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
										player={row.player}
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

type RevealOutcome = "won" | "answerMissed" | "wrong" | "removed";

const OUTCOME_HUE: Record<Exclude<RevealOutcome, "removed">, string> = {
	won: "var(--club-green)",
	answerMissed: "var(--club-amber)",
	wrong: "var(--club-danger)",
};

/**
 * How the active player's round went, from who actually got the card: in Pro
 * and Expert the right spot alone wins nothing when the artist, title or year
 * missed.
 */
export function revealOutcome(state: HitsterState): RevealOutcome {
	const recap = state.lastRecap;
	if (!recap || recap.activeRemoved) return "removed";
	const won = getHitsterModeConfig(state.mode).shared
		? recap.cardWonByTeam === true
		: recap.cardWonByParticipantId === recap.activeParticipantId;
	if (won) return "won";
	return recap.placementCorrect ? "answerMissed" : "wrong";
}

function Reveal({ bundle, state }: ScreenProps) {
	const messages = useMessages();
	const copy = messages.party.tv.hitster;
	const recap = state.lastRecap;
	const card = recap ? getHitsterCard(state.packId, recap.cardId) : undefined;
	if (!recap || !card) return null;
	const name = tvNameOf(bundle.participants, recap.activeParticipantId);
	const cards = timelineOf(state, recap.activeParticipantId);
	const outcome = revealOutcome(state);
	const won = outcome === "won";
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
	const cardWidth = timelineCardWidth({
		cards: shown.length - 1,
		...REVEAL_ROOM,
		big: BIG_CARD,
	});
	const titled = cardWidth >= TITLED_WIDTH;
	// Whose turn the host's Next round starts: the next seat still in the room.
	const next =
		state.turnOrder[
			nextHitsterSeat(
				state.turnOrder,
				state.activeIndex,
				tvPlayers(bundle.participants).map((p) => p._id),
			)
		];
	const takenBy =
		recap.cardWonByParticipantId !== undefined &&
		recap.cardWonByParticipantId !== recap.activeParticipantId
			? tvNameOf(bundle.participants, recap.cardWonByParticipantId)
			: undefined;
	const headline =
		outcome === "removed"
			? fmt(messages.games.hitster.bits.recap.activeRemovedLine, { name })
			: fmt(
					outcome === "won"
						? copy.rightSpot
						: outcome === "answerMissed"
							? copy.answerMissed
							: copy.wrongSpot,
					{ name },
				);
	return (
		<>
			<TurnHeader
				kicker={fmt(copy.round, { round: recap.roundNumber })}
				player={bundle.participants.find(
					(p) => p._id === recap.activeParticipantId,
				)}
				headline={headline}
				aside={
					outcome === "removed" ? null : (
						<span
							className="tv-chip"
							style={
								{
									"--chip-hue": OUTCOME_HUE[outcome],
								} as CSSProperties
							}
						>
							{won ? (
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
							{won
								? copy.rightSpotDetail
								: outcome === "answerMissed"
									? copy.answerMissedDetail
									: copy.wrongSpotDetail}
						</span>
					)
				}
			/>
			<div
				className="flex flex-1 flex-col justify-center"
				style={{ gap: tvSize(1.25) }}
			>
				<div
					className="flex w-full min-w-0 flex-wrap items-center justify-center"
					style={cardRowStyle(cardWidth)}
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
							<YearCard key={entry.id} card={entry} titled={titled} />
						),
					)}
				</div>
				{takenBy ? (
					<p className="tv-title text-center">
						{fmt(copy.cardTakenBy, { name: takenBy })}
					</p>
				) : null}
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
	const recap = state.lastRecap;
	const lastSong = recap
		? getHitsterCard(state.packId, recap.cardId)
		: undefined;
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
						<TvAvatar player={winner.player} size={tvSize(6.25)} ring />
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
									<TvPlayer
										player={row.player}
										name={`${row.name} · ${row.cards}`}
										size={1.75}
									/>
								</li>
							))}
						</ol>
					</>
				) : null}
				{lastSong ? (
					<section
						className="tv-card flex items-center text-left"
						style={{ gap: tvSize(1), padding: `${tvSize(0.6)} ${tvSize(1)}` }}
					>
						<span className="tv-title tv-num text-[var(--tv-hue)]">
							{lastSong.releaseYear}
						</span>
						<span className="flex min-w-0 flex-col">
							<span className="tv-kicker">{copy.finalSong}</span>
							<span className="tv-body truncate">{lastSong.title}</span>
							<span className="tv-caption tv-muted truncate">
								{lastSong.artistNames.join(", ")}
							</span>
						</span>
					</section>
				) : null}
				<p className="tv-body tv-muted">
					{fmt(messages.party.tv.waitingForNewGame, { name: host })}
				</p>
			</div>
		</>
	);
}
