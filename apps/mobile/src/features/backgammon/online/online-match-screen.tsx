import { ONLINE_OPTION_KEYS } from "@arcadeclub/core/backgammon-local";
/**
 * An online match: the board from this player's side, whose turn it is,
 * and the invite while the second seat is empty. Every action goes to
 * Convex; the board redraws from the live bundle.
 */

import {
	BACKGAMMON_COLORS,
	type BackgammonColor,
	type BackgammonMovePlan,
} from "@arcadeclub/core/backgammon";
import {
	backgammonOutcome,
	canOfferDouble,
} from "@arcadeclub/core/backgammon-cube";
import {
	DEFAULT_ONLINE_OPTIONS,
	type OnlineOptions,
} from "@arcadeclub/core/backgammon-local";
import { cubeResultMessage } from "@arcadeclub/core/backgammon-messages";
import { occupant, opponent } from "@arcadeclub/core/duel";
import { gameErrorMessage } from "@arcadeclub/core/errors";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { Notice } from "../../../ui/notice";
import { AppText } from "../../../ui/text";
import { useAskForPushOnStart } from "../../notifications/push-provider";
import { OnlineScreenFrame } from "../../sessions/components/online-screen-frame";
import { InviteQr } from "../../sessions/host/invite-qr";
import { shareInvite } from "../../sessions/host/share-invite";
import { RoomClosedScreen } from "../../sessions/room/room-closed-screen";
import { webJoinUrl } from "../../sessions/session-links";
import { BackgammonBoard } from "../board/backgammon-board";
import { useBoardSelection } from "../board/use-board-selection";
import { BoardScreen } from "../components/board-screen";
import { colorLabel } from "../components/color-label";
import { MatchPanel } from "../components/match-panel";
import { OptionsPanel } from "../components/options-panel";
import { TURN_HINT_MESSAGE, turnHint } from "../components/turn-hint";
import { BackgammonRulesSheet } from "../rules/backgammon-rules-sheet";
import {
	type LiveMatch,
	type OnlineMatch,
	useOnlineMatch,
} from "./use-online-match";

export function OnlineMatchScreen({ sessionId }: { sessionId: string }) {
	const { t } = useI18n();
	const match = useOnlineMatch(sessionId);
	if (match.closed) {
		return (
			<RoomClosedScreen
				title={t.games.backgammon.waitingRoom.onlineTitle}
				reason={match.closed}
			/>
		);
	}
	if (!match.live) {
		return (
			<OnlineScreenFrame
				title={t.games.backgammon.waitingRoom.onlineTitle}
				loading={match.loading}
				blocked={t.common.session.unavailable}
			/>
		);
	}
	return <OnlineMatchLoaded match={match} live={match.live} />;
}

function OnlineMatchLoaded({
	match,
	live,
}: {
	match: OnlineMatch;
	live: LiveMatch;
}) {
	const { t, locale } = useI18n();
	const copy = t.games.backgammon;
	const [options, setOptions] = useState<OnlineOptions>(DEFAULT_ONLINE_OPTIONS);
	const [rulesOpen, setRulesOpen] = useState(false);
	const { turn, state } = live;
	const { session } = live.bundle;
	// A watcher has no turn to be told of.
	useAskForPushOnStart(session.status === "active" && !!match.myColor);
	const { cube } = state;
	const outcome = backgammonOutcome(turn, cube);
	const winner = outcome?.winner ?? null;
	const pending = cube?.offeredBy;

	const onPlan = (plan: BackgammonMovePlan) =>
		match.play(plan, { autoSwitchTurn: options.autoSwitchTurn });
	const selection = useBoardSelection({
		state: turn,
		interactive: match.isMyTurn && !match.busy && !pending,
		autoCombine: options.autoCombine,
		onPlan,
	});

	const won = Boolean(winner && winner === match.myColor);

	const viewer: BackgammonColor = match.myColor ?? "white";
	const opponentColor = opponent(BACKGAMMON_COLORS, viewer);
	const opponentSeatName = match.nameOf(occupant(state, opponentColor));
	const winningPlayer = winner
		? live.bundle.participants.find((p) => p._id === occupant(state, winner))
		: undefined;
	// While a double waits, the side that must answer it is the one to act.
	const actorColor = pending
		? opponent(BACKGAMMON_COLORS, pending)
		: turn.activeColor;
	const activeName =
		match.nameOf(occupant(state, actorColor)) ?? colorLabel(copy, actorColor);
	const waiting = state.phase === "waiting";
	const nameFor = (color: BackgammonColor) =>
		match.nameOf(occupant(state, color)) ?? colorLabel(copy, color);
	const names = { white: nameFor("white"), black: nameFor("black") };
	const answering = Boolean(
		pending && match.myColor && match.myColor !== pending,
	);
	const cubeMessage =
		cube && outcome
			? cubeResultMessage(locale, copy.cube, outcome, names)
			: cube && pending
				? match.myColor === pending
					? fmt(copy.cube.youOffered, {
							value: cube.value * 2,
							name: names[opponent(BACKGAMMON_COLORS, pending)],
						})
					: answering
						? fmt(copy.cube.offeredToYou, {
								value: cube.value * 2,
								name: names[pending],
							})
						: fmt(copy.cube.offered, {
								color: names[pending],
								value: cube.value * 2,
								other: names[opponent(BACKGAMMON_COLORS, pending)],
							})
				: null;

	const hint = match.isMyTurn ? turnHint(turn, selection.selected) : null;
	const invite = session.shareToken ? { token: session.shareToken } : null;
	const inviteUrl = invite && webJoinUrl(invite);

	return (
		<BoardScreen
			title={copy.waitingRoom.onlineTitle}
			board={(width) => (
				<BackgammonBoard
					state={turn}
					viewer={viewer}
					width={width}
					showNumbers={options.showNumbers}
					control={selection}
					testID="bg-board"
				/>
			)}
		>
			{waiting ? (
				<Card>
					<View style={styles.section}>
						<AppText variant="heading" accessibilityRole="header">
							{copy.waitingRoom.waitingHeading}
						</AppText>
						<AppText variant="secondary">
							{copy.waitingRoom.shareToClaimBlackSeat}
						</AppText>
						{invite && inviteUrl ? (
							<>
								<InviteQr value={inviteUrl} size={160} />
								<Button
									label={copy.waitingRoom.sendInvite}
									onPress={() =>
										void shareInvite(t, t.catalog.backgammon.title, invite)
									}
									testID="bg-share-invite"
								/>
							</>
						) : (
							<Notice tone="info" message={copy.waitingRoom.noInviteLink} />
						)}
					</View>
				</Card>
			) : (
				<MatchPanel
					turn={turn}
					winner={
						winner && {
							color: winner,
							name: winningPlayer?.displayName ?? colorLabel(copy, winner),
							avatar: winningPlayer?.avatar,
							hue: winningPlayer?.hue,
							isYou: won,
						}
					}
					heading={
						actorColor === match.myColor
							? t.common.session.yourTurn
							: fmt(copy.waitingRoom.waitingForPlayerToPlay, {
									name: activeName,
								})
					}
					message={
						cubeMessage ??
						selection.notice ??
						(hint
							? copy.board[TURN_HINT_MESSAGE[hint]]
							: match.myColor
								? null
								: copy.waitingRoom.bothSeatsClaimed)
					}
					canAct={match.isMyTurn && !pending}
					cube={
						cube && {
							value: cube.value,
							owner: cube.owner,
							offeredBy: cube.offeredBy,
							onDouble:
								match.isMyTurn &&
								match.myColor &&
								canOfferDouble(
									turn,
									cube,
									match.myColor,
									state.phase === "active",
								)
									? () => void match.double()
									: undefined,
							onTake: answering
								? () => void match.answerDouble(true)
								: undefined,
							onPass: answering
								? () => void match.answerDouble(false)
								: undefined,
						}
					}
					busy={match.busy}
					onRoll={() => void match.roll()}
					onEndTurn={() => void match.endTurn()}
					finishedAction={
						match.myColor ? (
							<Button
								label={t.common.match.rematch}
								onPress={() => void match.rematch()}
								busy={match.busy}
								testID="bg-rematch"
							/>
						) : null
					}
				/>
			)}
			<Notice
				message={
					match.error
						? gameErrorMessage(
								t,
								match.error,
								t.common.errors.somethingWentWrong,
							)
						: null
				}
			/>
			{match.myColor ? (
				<AppText variant="caption" style={styles.inset}>
					{opponentSeatName
						? fmt(copy.waitingRoom.youArePlayingAgainst, {
								color: colorLabel(copy, match.myColor),
								name: opponentSeatName,
							})
						: fmt(copy.waitingRoom.youArePlaying, {
								color: colorLabel(copy, match.myColor),
							})}
				</AppText>
			) : null}
			<OptionsPanel
				options={options}
				keys={ONLINE_OPTION_KEYS}
				onChange={(key, value) =>
					setOptions((current) => ({ ...current, [key]: value }))
				}
			/>
			<Button
				variant="plain"
				label={copy.rules.button}
				onPress={() => setRulesOpen(true)}
				testID="bg-rules"
			/>
			<BackgammonRulesSheet
				open={rulesOpen}
				onClose={() => setRulesOpen(false)}
			/>
		</BoardScreen>
	);
}

const styles = StyleSheet.create({
	section: { gap: spacing.md },
	/** Lines up with the text inside the cards above and below. */
	inset: { paddingHorizontal: spacing.lg },
});
