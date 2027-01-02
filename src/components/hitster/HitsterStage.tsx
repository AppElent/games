import {
	getHitsterModeConfig,
	type HitsterMode,
	hitsterAsksArtistTitle,
	hitsterSecondsLeft,
	hitsterTimelineFor,
	hitsterWatchedGap,
} from "@arcadeclub/core/hitster";
import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import { ResultScreen } from "#/components/games/ResultScreen";
import { useGuestId } from "#/lib/games/sessions";
import { useGameAction } from "#/lib/games/use-game-action";
import { fmt, plural, useI18n } from "#/lib/i18n";
import { useNow } from "#/lib/use-now";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
	type HitsterBundle,
	HitsterScoreboard,
	type HitsterState,
	participantName,
	RecapPanel,
	RulesPanel,
	resolveTimelineCards,
	TimelineRow,
	TokenPips,
	VinylDisc,
} from "./HitsterBits";

function useCountdown(state: HitsterState) {
	const active =
		state.phase === "nowPlaying" &&
		state.turnTimerSeconds &&
		state.roundStartedAt;
	const now = useNow(1000, Boolean(active));
	if (!active || !state.turnTimerSeconds || !state.roundStartedAt) {
		return null;
	}
	return hitsterSecondsLeft(state.turnTimerSeconds, state.roundStartedAt, now);
}

function AnswerInputs({
	mode,
	forSteal,
	artist,
	title,
	year,
	onArtist,
	onTitle,
	onYear,
}: {
	mode: HitsterMode;
	forSteal: boolean;
	artist: string;
	title: string;
	year: string;
	onArtist: (value: string) => void;
	onTitle: (value: string) => void;
	onYear: (value: string) => void;
}) {
	const { messages } = useI18n();
	const stage = messages.games.hitster.stage;
	const config = getHitsterModeConfig(mode);
	const showArtistTitle = hitsterAsksArtistTitle(config, forSteal);
	if (!showArtistTitle && !config.needsYear) {
		return null;
	}
	const inputClass = "w-full rounded-xl club-field px-3 py-2.5";
	return (
		<div className="grid gap-2 sm:grid-cols-2">
			{showArtistTitle ? (
				<>
					<label className="block text-sm text-[var(--club-muted)]">
						{config.needsArtistTitle
							? stage.artistLabelRequired
							: stage.artistLabelBonus}
						<input
							className={`mt-1 ${inputClass}`}
							value={artist}
							onChange={(event) => onArtist(event.target.value)}
							placeholder={stage.artistPlaceholder}
						/>
					</label>
					<label className="block text-sm text-[var(--club-muted)]">
						{config.needsArtistTitle
							? stage.titleLabelRequired
							: stage.titleLabelBonus}
						<input
							className={`mt-1 ${inputClass}`}
							value={title}
							onChange={(event) => onTitle(event.target.value)}
							placeholder={stage.titlePlaceholder}
						/>
					</label>
				</>
			) : null}
			{config.needsYear ? (
				<label className="block text-sm text-[var(--club-muted)]">
					{stage.exactYearLabel}
					<input
						className={`mt-1 ${inputClass}`}
						value={year}
						onChange={(event) => onYear(event.target.value)}
						inputMode="numeric"
						placeholder={stage.yearPlaceholder}
					/>
				</label>
			) : null}
		</div>
	);
}

function PlacementForm({
	bundle,
	participantId,
	forSteal,
}: {
	bundle: HitsterBundle;
	participantId: Id<"sessionParticipants">;
	forSteal: boolean;
}) {
	const { messages } = useI18n();
	const stage = messages.games.hitster.stage;
	const state = bundle.state as HitsterState;
	const submitGuess = useMutation(api.hitster.submitGuess);
	const submitSteal = useMutation(api.hitster.submitSteal);
	const previewGap = useMutation(api.hitster.previewGap);
	const [dropIndex, setDropIndex] = useState<number | undefined>(undefined);
	const [artist, setArtist] = useState("");
	const [title, setTitle] = useState("");
	const [year, setYear] = useState("");
	const { error, run } = useGameAction();
	const guestId = useGuestId();
	const [busy, setBusy] = useState(false);

	const timeline = hitsterTimelineFor(state, participantId);
	const cards = timeline ? resolveTimelineCards(state, timeline.cardIds) : [];

	return (
		<div className="space-y-4">
			<p className="text-sm text-[var(--club-muted)]">
				{stage.placementInstructions}
			</p>
			<TimelineRow
				cards={cards}
				selectedDrop={dropIndex}
				onSelectDrop={(index) => {
					setDropIndex(index);
					// Spectators follow the active player's gap. Best effort: a lost
					// preview only delays what they see, so it reports nothing.
					if (!forSteal && state.roundStartedAt !== undefined) {
						previewGap({
							sessionId: bundle.session._id,
							participantId,
							guestId,
							turnStartedAt: state.roundStartedAt,
							dropIndex: index,
						}).catch(() => {});
					}
				}}
			/>
			<AnswerInputs
				mode={state.mode}
				forSteal={forSteal}
				artist={artist}
				title={title}
				year={year}
				onArtist={setArtist}
				onTitle={setTitle}
				onYear={setYear}
			/>
			{error ? <p className="text-sm text-orange-300">{error}</p> : null}
			<button
				type="button"
				disabled={busy || dropIndex === undefined}
				className="rounded-xl bg-blue-600 px-5 py-3 font-bold text-[#fff] transition disabled:cursor-not-allowed disabled:opacity-50"
				onClick={async () => {
					if (dropIndex === undefined) {
						return;
					}
					setBusy(true);
					const payload = {
						sessionId: bundle.session._id,
						participantId,
						guestId,
						dropIndex,
						artistGuess: artist.trim() || undefined,
						titleGuess: title.trim() || undefined,
						yearGuess: year.trim() ? Number(year.trim()) : undefined,
					};
					await run(
						() => (forSteal ? submitSteal(payload) : submitGuess(payload)),
						stage.submitError,
					);
					setBusy(false);
				}}
			>
				{forSteal ? stage.stealSubmit : stage.lockPlacement}
			</button>
		</div>
	);
}

export function HitsterStage({
	bundle,
	participantId,
}: {
	bundle: HitsterBundle;
	participantId: Id<"sessionParticipants">;
}) {
	const { locale, messages } = useI18n();
	const stage = messages.games.hitster.stage;
	const state = bundle.state;
	const [stealOpen, setStealOpen] = useState(false);
	// Cancel hands focus back to the steal button it replaced.
	const refocusSteal = useRef(false);
	// A steal form belongs to one turn. Round numbers restart with Play Again,
	// so the turn is known by when it started.
	const [stealTurn, setStealTurn] = useState(state?.roundStartedAt);
	if (state && state.roundStartedAt !== stealTurn) {
		setStealTurn(state.roundStartedAt);
		setStealOpen(false);
	}
	const remaining = useCountdown((state ?? { phase: "lobby" }) as HitsterState);
	if (!state) {
		return (
			<p className="text-[var(--club-muted)]">{stage.hostStillSettingUp}</p>
		);
	}
	const mode = state.mode;
	const config = getHitsterModeConfig(mode);
	const activeParticipantId = state.turnOrder[state.activeIndex];
	const activeName = participantName(
		bundle,
		activeParticipantId,
		messages.games.hitster.bits,
	);
	const isActive = activeParticipantId === participantId;
	const myTokens =
		state.tokens.find((entry) => entry.participantId === participantId)
			?.tokens ?? 0;
	const myTimeline = hitsterTimelineFor(state, participantId);
	const myClaim = state.stealClaims.some(
		(claim) => claim.participantId === participantId,
	);
	const isPlaying = state.turnOrder.includes(participantId);
	const watched = isActive ? undefined : hitsterWatchedGap(state);
	const watchedMarker = watched && {
		dropIndex: watched.dropIndex,
		label: fmt(
			watched.locked
				? messages.games.hitster.bits.timeline.lockedHere
				: messages.games.hitster.bits.timeline.lookingHere,
			{ name: activeName },
		),
		locked: watched.locked,
	};
	// Spoken as it moves: the marker itself remounts, so it cannot announce.
	const watchedAnnouncement =
		watchedMarker &&
		`${watchedMarker.label}, ${fmt(messages.games.hitster.bits.timeline.gapPosition, { position: watchedMarker.dropIndex + 1 })}`;
	const activeTimeline = config.shared
		? undefined
		: hitsterTimelineFor(state, activeParticipantId);

	const winner = bundle.participants.find(
		(player) => player._id === state.winnerParticipantId,
	);
	const winnerName = state.winnerParticipantId
		? participantName(
				bundle,
				state.winnerParticipantId,
				messages.games.hitster.bits,
			)
		: null;
	const status =
		state.phase === "lobby"
			? stage.statusWaitingForHost
			: state.phase === "nowPlaying"
				? fmt(stage.statusNowPlaying, {
						round: state.roundNumber,
						name: activeName,
					})
				: state.phase === "reveal"
					? fmt(stage.statusRevealed, { round: state.roundNumber })
					: stage.statusGameOver;

	return (
		<div className="space-y-5">
			<div
				aria-live="polite"
				className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--club-line)] bg-[var(--club-panel)] px-4 py-3"
			>
				<span className="font-semibold text-[var(--club-text)]">{status}</span>
				<span className="flex items-center gap-2 text-sm text-[var(--club-muted)]">
					{remaining !== null ? (
						<span className="rounded-full bg-[var(--club-line)] px-3 py-1 font-bold tabular-nums text-[var(--club-text)]">
							{fmt(stage.remainingSeconds, { count: remaining })}
						</span>
					) : null}
					{!config.shared && config.tokenCap > 0 && isPlaying ? (
						<TokenPips tokens={myTokens} />
					) : null}
					{config.shared ? <TokenPips tokens={state.coopTokens ?? 0} /> : null}
				</span>
			</div>

			{state.phase === "lobby" ? (
				<section className="space-y-4">
					<h2 className="text-2xl font-bold tracking-tight text-[var(--club-text)]">
						{fmt(stage.howItWorksHeading, {
							mode: messages.games.hitster.modes[state.mode].label,
						})}
					</h2>
					<RulesPanel state={state} />
				</section>
			) : null}

			{state.phase === "nowPlaying" ? (
				isActive ? (
					<section className="rounded-3xl border border-[var(--club-line)] bg-[var(--club-panel)] p-5">
						<h2 className="mb-4 text-2xl font-bold tracking-tight text-[var(--club-text)]">
							{stage.yourTurnHeading}
						</h2>
						{state.pendingGuess ? (
							<div className="py-8 text-center">
								<VinylDisc spinning />
								<p className="mt-4 font-semibold text-[var(--club-text)]">
									{stage.placementLocked}
								</p>
								<p className="text-sm text-[var(--club-soft)]">
									{stage.waitingForHostReveal}
								</p>
							</div>
						) : (
							<PlacementForm
								bundle={bundle}
								participantId={participantId}
								forSteal={false}
							/>
						)}
					</section>
				) : (
					<section className="rounded-3xl border border-[var(--club-line)] bg-[var(--club-panel)] p-6 text-center">
						<VinylDisc spinning />
						<h2 className="mt-4 text-2xl font-bold tracking-tight text-[var(--club-text)]">
							{stage.nowPlayingHeading}
						</h2>
						<p className="mt-1 text-[var(--club-muted)]">
							{fmt(
								state.pendingGuess
									? stage.activePlacingSongLocked
									: stage.activePlacingSongListen,
								{ name: activeName },
							)}
						</p>
						<p className="sr-only" aria-live="polite">
							{watchedAnnouncement ?? ""}
						</p>
						{activeTimeline && !(stealOpen && !myClaim) ? (
							<div className="mt-5 text-left" data-testid="active-timeline">
								<TimelineRow
									cards={resolveTimelineCards(state, activeTimeline.cardIds)}
									marker={watchedMarker}
								/>
							</div>
						) : null}
						{config.stealsEnabled && isPlaying ? (
							myClaim ? (
								<p className="mt-4 text-sm font-semibold text-blue-700 dark:text-blue-200">
									{stage.stealClaimLocked}
								</p>
							) : myTokens > 0 ? (
								<div className="mt-5 text-left">
									{stealOpen ? (
										<div className="rounded-2xl border border-[var(--club-line)] bg-[var(--club-panel-strong)] p-4">
											<p className="mb-3 font-semibold text-[var(--club-text)]">
												{stage.stealFormHeading}
											</p>
											<PlacementForm
												bundle={bundle}
												participantId={participantId}
												forSteal
											/>
											<button
												type="button"
												className="mt-3 rounded-xl px-5 py-2.5 font-semibold text-[var(--club-muted)] hover:text-[var(--club-text)]"
												onClick={() => {
													refocusSteal.current = true;
													setStealOpen(false);
												}}
											>
												{messages.common.actions.cancel}
											</button>
										</div>
									) : (
										<div className="text-center">
											<button
												type="button"
												ref={(node) => {
													if (node && refocusSteal.current) {
														refocusSteal.current = false;
														node.focus();
													}
												}}
												className="rounded-xl club-btn-outline px-5 py-2.5 font-semibold text-[var(--club-text)] hover:border-[var(--club-soft)]"
												onClick={() => setStealOpen(true)}
											>
												{stage.stealButton}
											</button>
										</div>
									)}
								</div>
							) : (
								<p className="mt-4 text-sm text-[var(--club-soft)]">
									{stage.noTokensToSteal}
								</p>
							)
						) : null}
					</section>
				)
			) : null}

			{state.phase === "reveal" ? (
				<section className="space-y-4">
					<RecapPanel bundle={bundle} />
					<p className="text-sm text-[var(--club-soft)]">
						{stage.waitingForNextRound}
					</p>
				</section>
			) : null}

			{state.phase === "finished" ? (
				<section className="space-y-4">
					<ResultScreen
						result={{
							game: "hitster",
							title: state.coopResult
								? state.coopResult === "won"
									? stage.coopWon
									: stage.coopLost
								: winnerName
									? fmt(messages.common.results.winnersAnnouncement, {
											names: winnerName,
										})
									: stage.statusGameOver,
							winners: winnerName
								? [
										{
											name: winnerName,
											avatar: winner?.avatar,
											hue: winner?.hue,
										},
									]
								: [],
							celebrate:
								state.coopResult === "won"
									? state.turnOrder.includes(participantId)
									: Boolean(
											participantId &&
												participantId === state.winnerParticipantId,
										),
						}}
					>
						{state.lastRecap ? <RecapPanel bundle={bundle} /> : null}
						<HitsterScoreboard bundle={bundle} />
						{bundle.session.hostParticipantId === participantId ? null : (
							<p className="text-sm text-[var(--club-soft)]">
								{stage.waitingForPlayAgain}
							</p>
						)}
					</ResultScreen>
				</section>
			) : null}

			{state.phase !== "lobby" && myTimeline ? (
				<section>
					<h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--club-soft)]">
						{plural(
							locale,
							myTimeline.cardIds.length,
							config.shared
								? stage.teamTimelineHeading
								: stage.yourTimelineHeading,
						)}
					</h3>
					<TimelineRow
						cards={resolveTimelineCards(state, myTimeline.cardIds)}
						highlightCardId={
							state.phase === "reveal" || state.phase === "finished"
								? state.lastRecap?.cardId
								: undefined
						}
						// Co-op: the team's timeline is the one being placed on.
						marker={config.shared ? watchedMarker : undefined}
					/>
				</section>
			) : null}

			{state.phase !== "finished" && state.phase !== "lobby" ? (
				<HitsterScoreboard bundle={bundle} />
			) : null}
		</div>
	);
}
