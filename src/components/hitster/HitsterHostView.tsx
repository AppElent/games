import { getHitsterModeConfig } from "@arcadeclub/core/hitster";
import { getHitsterPack } from "@arcadeclub/core/hitster-packs";
import { isRemovedParticipant } from "@arcadeclub/core/sessions";
import { useMutation } from "convex/react";
import { JoinCodePanel } from "#/components/games/JoinCodePanel";
import { LobbyExitActions } from "#/components/games/LobbyExitActions";
import { ModerationActions } from "#/components/games/ModerationActions";
import { ParticipantList } from "#/components/games/ParticipantList";
import { SessionHostControls } from "#/components/games/SessionHostControls";
import { useSessionModeration } from "#/components/games/useSessionModeration";
import { ShowOnTvButton } from "#/components/party/ShowOnTvButton";
import { useGuestId } from "#/lib/games/sessions";
import { useGameAction } from "#/lib/games/use-game-action";
import { fmt, plural, useI18n } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { InviteFriendsButton } from "../profile/InviteFriends";
import type { HitsterBundle } from "./HitsterBits";
import { HitsterStage } from "./HitsterStage";

export function HitsterHostView({
	bundle,
	participantId,
	awayIds,
}: {
	bundle: HitsterBundle;
	participantId: Id<"sessionParticipants">;
	awayIds: ReadonlySet<string>;
}) {
	const { locale, messages } = useI18n();
	const hostView = messages.games.hitster.hostView;
	const start = useMutation(api.hitster.start);
	const reveal = useMutation(api.hitster.reveal);
	const nextRound = useMutation(api.hitster.nextRound);
	const playAgain = useMutation(api.hitster.playAgain);
	const { error, run } = useGameAction();
	const moderation = useSessionModeration(
		bundle.session._id,
		bundle.session.hostParticipantId,
	);
	const guestId = useGuestId();
	const seat = { sessionId: bundle.session._id, participantId, guestId };
	const state = bundle.state;
	const config = state ? getHitsterModeConfig(state.mode) : null;
	// A player removed on their turn will never lock a card in.
	const activeRemoved = isRemovedParticipant(
		bundle.participants,
		state?.turnOrder[state.activeIndex],
	);
	const pack = state ? getHitsterPack(state.packId) : undefined;

	return (
		<div className="grid gap-5 lg:grid-cols-[1fr_300px]">
			<section className="space-y-5">
				<div className="flex flex-wrap items-start justify-between gap-4">
					<div>
						<p className="text-xs font-bold uppercase tracking-wide text-blue-600 dark:text-blue-300">
							{hostView.kicker}
						</p>
						<h1 className="text-3xl font-bold tracking-tight text-[var(--club-text)]">
							{fmt(hostView.roomHeading, {
								label: state
									? messages.games.hitster.modes[state.mode].label
									: messages.catalog.hitster.title,
							})}
						</h1>
						{state && pack ? (
							<p className="mt-1 text-sm text-[var(--club-soft)]">
								{state.phase !== "lobby"
									? fmt(hostView.packSummaryWithTracks, {
											packTitle: pack.title,
											target: state.targetCards,
											count: state.deckRemaining,
										})
									: fmt(hostView.packSummaryNoTracks, {
											packTitle: pack.title,
											target: state.targetCards,
										})}
							</p>
						) : null}
					</div>
					<div className="flex items-center gap-2">
						<ShowOnTvButton
							music
							joinCode={bundle.session.joinCode}
							className="club-btn-outline inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold text-[var(--club-text)]"
						/>
						<JoinCodePanel tone="hitster" joinCode={bundle.session.joinCode} />
						<InviteFriendsButton
							session={{
								sessionId: bundle.session._id,
								isHost: true,
								status: bundle.session.status,
								joinCode: bundle.session.joinCode,
							}}
						/>
					</div>
				</div>

				{error ? <p className="text-sm text-orange-300">{error}</p> : null}

				{state?.phase === "lobby" ? (
					<div className="rounded-3xl border border-[var(--club-line)] bg-[var(--club-panel)] p-6">
						<p className="text-[var(--club-muted)]">
							{config?.shared
								? hostView.lobbyInstructionsShared
								: hostView.lobbyInstructionsSolo}
						</p>
						<button
							type="button"
							className="mt-4 rounded-xl bg-blue-600 px-6 py-3 font-bold text-[#fff]"
							onClick={() => run(() => start(seat), hostView.actionFailed)}
						>
							{hostView.startGame}
						</button>
						<div className="mt-4 max-w-xs">
							<LobbyExitActions
								sessionId={bundle.session._id}
								sessionStatus={bundle.session.status}
								hostParticipantId={participantId}
							/>
						</div>
					</div>
				) : null}

				{state?.phase === "nowPlaying" ? (
					<div className="rounded-3xl border border-blue-500/30 bg-blue-500/5 p-5">
						<p className="text-xs font-bold uppercase tracking-wide text-blue-600 dark:text-blue-300">
							{hostView.djPanelKicker}
						</p>
						{bundle.hostPlayback ? (
							<details className="mt-2">
								<summary className="cursor-pointer font-semibold text-[var(--club-text)]">
									{hostView.revealTrackSummary}
								</summary>
								<div className="mt-2 text-[var(--club-text)]">
									<p className="font-bold">{bundle.hostPlayback.title}</p>
									<p className="text-sm text-[var(--club-soft)]">
										{bundle.hostPlayback.artistNames.join(", ")}
									</p>
									<div className="mt-2 flex flex-wrap gap-2">
										{[
											{
												href: bundle.hostPlayback.spotifyUrl,
												label: hostView.openInSpotify,
											},
											{
												href: bundle.hostPlayback.appleMusicUrl,
												label: hostView.openInAppleMusic,
											},
										].map(({ href, label }) => (
											<a
												key={label}
												className="inline-block rounded-lg bg-[var(--club-text)] px-4 py-2 text-sm font-bold text-[color:var(--club-bg)]"
												href={href}
												target="_blank"
												rel="noreferrer"
											>
												{label}
											</a>
										))}
									</div>
								</div>
							</details>
						) : null}
						<div className="mt-4 flex flex-wrap items-center justify-between gap-3">
							<span className="text-sm text-[var(--club-muted)]">
								{state.pendingGuess
									? hostView.placementLocked
									: hostView.waitingForPlacement}
								{config?.stealsEnabled
									? ` · ${plural(locale, state.stealClaims.length, hostView.stealClaims)}`
									: ""}
							</span>
							<button
								type="button"
								className="rounded-xl bg-[var(--club-text)] px-5 py-2.5 font-bold text-[color:var(--club-bg)] disabled:opacity-50"
								disabled={!state.pendingGuess && !activeRemoved}
								onClick={() => run(() => reveal(seat), hostView.actionFailed)}
							>
								{hostView.revealYear}
							</button>
						</div>
					</div>
				) : null}

				{state?.phase === "reveal" ? (
					<div className="flex justify-end">
						<button
							type="button"
							className="rounded-xl bg-[var(--club-text)] px-5 py-2.5 font-bold text-[color:var(--club-bg)]"
							onClick={() => run(() => nextRound(seat), hostView.actionFailed)}
						>
							{hostView.nextRound}
						</button>
					</div>
				) : null}

				{state?.phase === "finished" ? (
					<div className="flex justify-end">
						<button
							type="button"
							className="rounded-xl bg-blue-600 px-6 py-3 font-bold text-[#fff]"
							onClick={() => run(() => playAgain(seat), hostView.actionFailed)}
						>
							{messages.common.actions.playAgain}
						</button>
					</div>
				) : null}

				<HitsterStage bundle={bundle} participantId={participantId} />
			</section>
			<aside className="space-y-4">
				{moderation ? (
					<SessionHostControls
						moderation={moderation}
						title={bundle.session.title}
						locked={Boolean(bundle.session.locked)}
					/>
				) : null}
				<ParticipantList
					participants={bundle.participants}
					awayIds={awayIds}
					renderActions={
						moderation
							? (participant) => (
									<ModerationActions
										participant={participant}
										onTransferHost={() =>
											run(
												() => moderation.transferHost(participant._id),
												hostView.actionFailed,
											)
										}
										onKick={() =>
											run(
												() => moderation.kick(participant._id),
												hostView.actionFailed,
											)
										}
									/>
								)
							: undefined
					}
				/>
			</aside>
		</div>
	);
}
