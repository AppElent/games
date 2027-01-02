/**
 * A Hitster room: lobby, rounds, reveal and results, all from the live
 * bundle. The host also gets the DJ panel; every player sees their own
 * timeline (the team's in co-op).
 */
import { gameErrorMessage } from "@arcadeclub/core/errors";
import {
	hitsterAsksArtistTitle,
	hitsterTimelineFor,
	hitsterWatchedGap,
} from "@arcadeclub/core/hitster";
import { useKeepAwake } from "expo-keep-awake";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { haptics } from "../../../feedback/haptics";
import { fmt, plural, useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { Notice } from "../../../ui/notice";
import { Screen } from "../../../ui/screen";
import { AppText } from "../../../ui/text";
import { useResetOnChange } from "../../../ui/use-reset-on-change";
import { useSpokenChange } from "../../../ui/use-spoken-change";
import {
	playsWithOthers,
	useAskForPushOnStart,
} from "../../notifications/push-provider";
import { RoomHeader } from "../../party/components/room-header";
import { ReactionsFrame } from "../../party/reactions/reactions-frame";
import { ResultScreen } from "../../profile/results/result-screen";
import { OnlineScreenFrame } from "../../sessions/components/online-screen-frame";
import { AwayLine } from "../../sessions/room/away-line";
import { RoomClosedScreen } from "../../sessions/room/room-closed-screen";
import { DjPanel } from "./dj-panel";
import { HitsterMenu } from "./hitster-menu";
import { LobbyPanel } from "./lobby-panel";
import { LobbyRoster } from "./lobby-roster";
import { PlacementForm } from "./placement-form";
import { RecapPanel } from "./recap-panel";
import {
	type HitsterBundle,
	type LiveRoomView,
	participantName,
	roomView,
	showsOwnTimeline,
	timelineCards,
} from "./room-view";
import { Scoreboard } from "./scoreboard";
import { TimelineList } from "./timeline-list";
import { useCountdown } from "./use-countdown";
import { type HitsterRoom, useHitsterRoom } from "./use-hitster-room";

export function HitsterRoomScreen({ sessionId }: { sessionId: string }) {
	useKeepAwake();
	const { t } = useI18n();
	const room = useHitsterRoom(sessionId);
	const title = t.games.hitster.session.roomTitle;

	// A cancelled room is closed to everyone, seated or not.
	if (room.closed)
		return <RoomClosedScreen title={title} reason={room.closed} />;
	if (!room.bundle || !room.seat) {
		return (
			<OnlineScreenFrame
				title={title}
				loading={room.loading}
				blocked={
					room.bundle
						? t.common.session.notSeated
						: t.common.session.unavailable
				}
			/>
		);
	}

	const bundle = room.bundle;
	const seat = room.seat;
	const view = roomView(bundle, seat.participantId);
	return (
		<OnlineScreenFrame title={bundle.session.title}>
			<HitsterMenu bundle={bundle} seat={seat} isHost={view.isHost} />
			{view.state ? (
				<HitsterRoomLoaded
					room={room}
					bundle={bundle}
					view={view}
					viewerId={seat.participantId}
				/>
			) : (
				// The host has not picked a mode yet (rooms made by older builds).
				<Screen>
					<LobbyRoster bundle={bundle} viewerId={seat.participantId} />
					<AppText variant="secondary">
						{t.games.hitster.stage.statusWaitingForHost}
					</AppText>
				</Screen>
			)}
		</OnlineScreenFrame>
	);
}

function HitsterRoomLoaded({
	room,
	bundle,
	view,
	viewerId,
}: {
	room: HitsterRoom;
	bundle: HitsterBundle;
	view: LiveRoomView;
	viewerId: string;
}) {
	const { t, locale } = useI18n();
	const copy = t.games.hitster;
	const tokens = useTokens();
	const [stealOpen, setStealOpen] = useState(false);
	const { config, state: live } = view;
	useAskForPushOnStart(
		live.phase !== "lobby" && playsWithOthers(bundle.participants, viewerId),
	);
	const remaining = useCountdown(
		live.turnTimerSeconds,
		live.roundStartedAt,
		live.phase === "nowPlaying",
	);

	// A steal form belongs to one turn; round numbers restart with Play Again.
	useResetOnChange(live.roundStartedAt, () => setStealOpen(false));

	const phase = live.phase;
	useEffect(() => {
		if (phase === "reveal") haptics.answerRevealed();
	}, [phase]);

	const modeLabel = copy.modes[live.mode].label;
	const activeName = participantName(
		bundle,
		view.activeParticipantId,
		copy.bits.participantFallbackPlayer,
	);
	const myCards = view.myTimeline
		? timelineCards(live, view.myTimeline.cardIds)
		: [];
	// Watching: the gap the active player is on, locked in or still looking.
	const watched = view.isActive ? undefined : hitsterWatchedGap(live);
	const watchedMarker = watched && {
		label: fmt(
			watched.locked
				? copy.bits.timeline.lockedHere
				: copy.bits.timeline.lookingHere,
			{ name: activeName },
		),
		position: fmt(copy.bits.timeline.gapPosition, {
			position: watched.dropIndex + 1,
		}),
		locked: watched.locked,
	};
	useWatchedGapAnnouncement(watchedMarker);

	const winner = bundle.participants.find(
		(player) => player._id === live.winnerParticipantId,
	);
	const winnerName = live.winnerParticipantId
		? participantName(
				bundle,
				live.winnerParticipantId,
				copy.bits.participantFallbackPlayer,
			)
		: null;
	const status =
		live.phase === "lobby"
			? modeLabel
			: live.phase === "nowPlaying"
				? fmt(copy.stage.statusNowPlaying, {
						round: live.roundNumber,
						name: activeName,
					})
				: live.phase === "reveal"
					? fmt(copy.stage.statusRevealed, { round: live.roundNumber })
					: copy.stage.statusGameOver;

	const tokenLine = config.shared
		? plural(locale, live.coopTokens ?? 0, copy.bits.tokens.teamCount)
		: config.tokenCap > 0 && view.isPlaying
			? plural(locale, view.myTokens, copy.bits.tokens.count)
			: null;

	// Who plays, and the reveal: each is a new stage of the game, read out on
	// both platforms because the header has no live region.
	useSpokenChange(live.phase === "lobby" ? null : status, {
		liveRegion: false,
	});
	useSpokenChange(tokenLine);

	const reacting = live.phase !== "lobby";
	return (
		<ReactionsFrame
			sessionId={bundle.session._id}
			seat={room.seat}
			enabled={reacting}
			secret={view.isHost && live.phase === "nowPlaying"}
			participants={bundle.participants}
		>
			{/* The tray owns the bottom inset while it shows. */}
			<Screen inTabs={reacting}>
				<RoomHeader
					id="hitster"
					detail={status}
					player={bundle.participants.find(
						(p) =>
							p._id ===
							(phase === "lobby"
								? viewerId
								: phase === "reveal"
									? (live.lastRecap?.activeParticipantId ??
										view.activeParticipantId)
									: view.activeParticipantId),
					)}
					score={
						phase !== "lobby" && view.myTimeline
							? `${myCards.length} / ${live.targetCards}`
							: undefined
					}
				/>
				{reacting ? (
					<View style={styles.status} accessibilityLiveRegion="polite">
						<AppText variant="caption">
							{[
								remaining !== null
									? fmt(copy.stage.remainingSeconds, { count: remaining })
									: null,
								tokenLine,
							]
								.filter(Boolean)
								.join(" · ")}
						</AppText>
						{live.phase === "lobby" ? null : (
							<AwayLine players={bundle.participants} viewerId={viewerId} />
						)}
					</View>
				) : null}

				{live.phase === "lobby" ? (
					<LobbyPanel
						bundle={bundle}
						viewerId={viewerId}
						config={config}
						modeLabel={modeLabel}
						target={live.targetCards}
						isHost={view.isHost}
						seat={room.seat}
						busy={room.busy}
						onStart={() => void room.start()}
					/>
				) : null}

				{view.isHost ? (
					<DjPanel
						bundle={bundle}
						state={live}
						busy={room.busy}
						onReveal={() => void room.reveal()}
						onNextRound={() => void room.nextRound()}
					/>
				) : null}

				{live.phase === "nowPlaying" ? (
					<Card>
						<View style={styles.section}>
							{!view.isActive || live.pendingGuess ? (
								<AppText variant="heading">
									{t.party.tv.hitster.mysterySong}
								</AppText>
							) : null}
							<AppText variant="caption">
								{fmt(t.party.tv.hitster.playingOn, {
									name: participantName(
										bundle,
										bundle.session.hostParticipantId,
										t.common.session.host,
									),
								})}
							</AppText>
							{view.isActive ? (
								<View style={styles.section}>
									<AppText variant="heading" accessibilityRole="header">
										{copy.stage.yourTurnHeading}
									</AppText>
									{live.pendingGuess ? (
										<>
											<AppText variant="body" style={{ color: tokens.green }}>
												{copy.stage.placementLocked}
											</AppText>
											<AppText variant="secondary">
												{copy.stage.waitingForHostReveal}
											</AppText>
										</>
									) : (
										<PlacementForm
											cards={myCards}
											config={config}
											askArtistTitle={hitsterAsksArtistTitle(config, false)}
											submitLabel={copy.stage.lockPlacement}
											submitTestID="hitster-lock"
											busy={room.busy}
											onDropChange={(dropIndex) =>
												room.preview(live.roundStartedAt, dropIndex)
											}
											onSubmit={(answer) => {
												haptics.moveMade();
												void room.guess(answer);
											}}
										/>
									)}
								</View>
							) : (
								<View style={styles.section}>
									<AppText variant="secondary" tone="default">
										{fmt(
											live.pendingGuess
												? copy.stage.activePlacingSongLocked
												: copy.stage.activePlacingSongListen,
											{ name: activeName },
										)}
									</AppText>
									{!(stealOpen && !view.hasClaimed) && !config.shared ? (
										<TimelineList
											testID="active-timeline"
											selectedDrop={watched?.dropIndex}
											marker={watchedMarker}
											cards={timelineCards(
												live,
												hitsterTimelineFor(live, view.activeParticipantId)
													?.cardIds ?? [],
											)}
										/>
									) : null}
									{config.stealsEnabled && view.isPlaying ? (
										view.hasClaimed ? (
											<AppText variant="secondary">
												{copy.stage.stealClaimLocked}
											</AppText>
										) : view.myTokens < 1 ? (
											<AppText variant="caption">
												{copy.stage.noTokensToSteal}
											</AppText>
										) : stealOpen ? (
											<>
												<AppText variant="heading">
													{copy.stage.stealFormHeading}
												</AppText>
												<PlacementForm
													cards={myCards}
													config={config}
													askArtistTitle={hitsterAsksArtistTitle(config, true)}
													submitLabel={copy.stage.stealSubmit}
													submitTestID="hitster-lock-steal"
													busy={room.busy}
													onSubmit={(answer) => {
														haptics.moveMade();
														void room.steal(answer);
													}}
												/>
												<Button
													variant="plain"
													label={t.common.actions.cancel}
													onPress={() => setStealOpen(false)}
												/>
											</>
										) : (
											<Button
												variant="secondary"
												label={copy.stage.stealButton}
												onPress={() => setStealOpen(true)}
												testID="hitster-steal"
											/>
										)
									) : null}
								</View>
							)}
						</View>
					</Card>
				) : null}

				{live.phase === "reveal" || live.phase === "finished" ? (
					<Card>
						<View style={styles.section}>
							{live.phase === "finished" ? (
								<ResultScreen
									result={{
										game: "hitster",
										title: live.coopResult
											? live.coopResult === "won"
												? copy.stage.coopWon
												: copy.stage.coopLost
											: winnerName
												? fmt(t.common.results.winnersAnnouncement, {
														names: winnerName,
													})
												: copy.stage.statusGameOver,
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
											live.coopResult === "won"
												? view.isPlaying
												: Boolean(
														viewerId && viewerId === live.winnerParticipantId,
													),
									}}
								>
									<RecapPanel bundle={bundle} state={live} />
									<Scoreboard bundle={bundle} state={live} />
									{view.isHost ? (
										<Button
											label={t.common.actions.playAgain}
											busy={room.busy}
											onPress={() => void room.playAgain()}
											testID="hitster-play-again"
										/>
									) : (
										<AppText variant="caption">
											{copy.stage.waitingForPlayAgain}
										</AppText>
									)}
								</ResultScreen>
							) : (
								<>
									<RecapPanel bundle={bundle} state={live} />
									{!view.isHost ? (
										<AppText variant="caption">
											{copy.stage.waitingForNextRound}
										</AppText>
									) : null}
								</>
							)}
						</View>
					</Card>
				) : null}

				{live.phase === "reveal" ? (
					<Card>
						<Scoreboard bundle={bundle} state={live} />
					</Card>
				) : null}

				<Notice
					message={
						room.error
							? gameErrorMessage(
									t,
									room.error,
									t.common.errors.somethingWentWrong,
								)
							: null
					}
				/>

				{showsOwnTimeline(view, stealOpen) ? (
					<View style={styles.section}>
						<AppText variant="label" accessibilityRole="header">
							{plural(
								locale,
								myCards.length,
								config.shared
									? copy.stage.teamTimelineHeading
									: copy.stage.yourTimelineHeading,
							).toUpperCase()}
						</AppText>
						<TimelineList
							cards={myCards}
							testID="hitster-timeline"
							// Co-op: the team's timeline is the one being placed on.
							{...(config.shared && live.phase === "nowPlaying"
								? { selectedDrop: watched?.dropIndex, marker: watchedMarker }
								: {})}
						/>
					</View>
				) : null}
			</Screen>
		</ReactionsFrame>
	);
}

/**
 * Says where the active player is looking as it moves: the marker remounts in
 * each gap, so it cannot announce itself. It waits its turn behind the other
 * announcements instead of cutting them off.
 */
function useWatchedGapAnnouncement(
	marker: { label: string; position: string } | undefined,
) {
	useSpokenChange(marker ? `${marker.label}, ${marker.position}` : null, {
		onMount: true,
		liveRegion: false,
	});
}

const styles = StyleSheet.create({
	status: { gap: spacing.xxs },
	section: { gap: spacing.md },
});
