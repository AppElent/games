/**
 * The lobby and the late-join picker. Everyone, the host included, picks a
 * team by tapping its card; the host shares the code and starts the game.
 */
import { lobbyReady } from "@arcadeclub/core/beat-the-clock";
import { Pressable, StyleSheet, View } from "react-native";
import { haptics } from "../../../feedback/haptics";
import { fmt, plural } from "../../../i18n";
import { radius, spacing, type Tokens, useThemedStyles } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { AppText } from "../../../ui/text";
import { useSpokenChange } from "../../../ui/use-spoken-change";
import { useRoomIdentity } from "../../party/components/room-identity";
import { RoomInvite } from "../../party/components/room-invite";
import { Avatar } from "../../profile/avatar/avatar";
import { LobbyExitActions } from "../../sessions/host/lobby-exit-actions";
import { useAwayIds } from "../../sessions/room/away-line";
import { type ClockScreenProps, TeamChip, useClockCopy } from "./clock-bits";

export function ClockLobby(props: ClockScreenProps) {
	const { bundle, view, room } = props;
	const { locale, copy, teams } = useClockCopy();
	const { state, session } = bundle;
	const hostName = view.name(session.hostParticipantId);
	const ready = lobbyReady(
		{ ...state, deck: [], used: [], turn: undefined },
		view.players.map((p) => p._id),
	);
	// A host alone has nobody to sort into teams yet: no team cards, no
	// "No team yet" line about themselves and no Shuffle until someone joins.
	const alone = view.players.length <= 1 && view.isHost;
	const host = bundle.participants.find(
		(p) => p._id === session.hostParticipantId,
	);
	const myTeam = view.myTeam;
	const code = session.joinCode;
	const identity = useRoomIdentity(
		bundle.participants.find((p) => p._id === bundle.viewerId),
	);
	const status = view.isHost
		? null
		: myTeam === undefined && !view.isWatcher
			? copy.lobby.statusPick
			: fmt(copy.lobby.statusWaiting, { host: hostName });
	useSpokenChange(status);

	return (
		<>
			{identity.picker}
			{!view.isHost ? identity.card : null}
			{view.isHost ? (
				code ? (
					<RoomInvite code={code} sessionId={session._id} />
				) : null
			) : (
				<View style={styles.gap}>
					<AppText variant="title" accessibilityRole="header">
						{view.isWatcher
							? copy.lobby.title
							: myTeam === undefined
								? copy.lobby.pickTitle
								: fmt(copy.lobby.onTeamTitle, { team: teams.team(myTeam) })}
					</AppText>
					<AppText variant="secondary">
						{view.isWatcher
							? copy.lobby.watching
							: myTeam === undefined
								? copy.lobby.pickBody
								: fmt(copy.lobby.onTeamBody, { host: hostName })}
					</AppText>
				</View>
			)}

			{alone ? (
				<Card>
					<View style={styles.center}>
						<AppText variant="heading">{copy.lobby.emptyTitle}</AppText>
						<AppText variant="secondary" style={styles.centerText}>
							{copy.lobby.emptyBody}
						</AppText>
						<View style={styles.player}>
							<Avatar
								name={hostName}
								avatar={host?.avatar}
								hue={host?.hue}
								size={28}
							/>
							<AppText variant="control" style={styles.shrink}>
								{copy.lobby.aloneHost}
							</AppText>
						</View>
					</View>
				</Card>
			) : (
				<TeamCards {...props} onChangeAvatar={identity.change} />
			)}

			{!alone && view.unassigned.length > 0 ? (
				<AppText variant="secondary">
					{fmt(copy.lobby.noTeam, {
						names: teams.names(
							view.unassigned.map((p) =>
								p._id === bundle.viewerId
									? fmt(copy.lobby.you, { name: p.displayName })
									: p.displayName,
							),
						),
					})}
				</AppText>
			) : null}

			{view.isHost ? (
				<>
					{alone ? null : (
						<Button
							variant="secondary"
							label={copy.lobby.shuffle}
							busy={room.pending === "shuffle"}
							onPress={() => void room.shuffleTeams()}
							testID="clock-shuffle"
						/>
					)}
					{ready ? null : (
						<AppText variant="caption" style={styles.centerText}>
							{copy.lobby.need}
						</AppText>
					)}
					<Button
						label={copy.lobby.start}
						disabled={!ready}
						busy={room.pending === "start"}
						onPress={() => void room.start()}
						testID="clock-start"
					/>
					{room.seat ? (
						<LobbyExitActions
							game="beat-the-clock"
							sessionStatus={session.status}
							seat={room.seat}
						/>
					) : null}
				</>
			) : (
				<AppText
					variant="secondary"
					style={styles.centerText}
					accessibilityLiveRegion="polite"
				>
					{status}
				</AppText>
			)}
			<AppText variant="caption" style={styles.centerText}>
				{plural(locale, view.players.length, copy.lobby.teamCount)}
			</AppText>
		</>
	);
}

/** A player joining a game in progress: pick a team, play from its next turn. */
export function ClockLate(props: ClockScreenProps) {
	const { bundle, view } = props;
	const { copy, teams } = useClockCopy();
	const picked = view.myPendingTeam ?? view.myTeam;
	const status =
		picked === undefined
			? copy.lobby.statusPick
			: fmt(copy.lobby.statusLate, {
					team: teams.team(bundle.state.turn?.team ?? 0),
				});
	useSpokenChange(status);
	return (
		<>
			<View style={styles.gap}>
				<AppText variant="title" accessibilityRole="header">
					{copy.lobby.lateTitle}
				</AppText>
				<AppText variant="secondary">
					{picked === undefined
						? fmt(copy.lobby.lateBody, { turn: bundle.state.turnNumber })
						: copy.lobby.lateOnTeamBody}
				</AppText>
			</View>
			<TeamCards {...props} />
			<AppText
				variant="secondary"
				style={styles.centerText}
				accessibilityLiveRegion="polite"
			>
				{status}
			</AppText>
		</>
	);
}

function TeamCards({
	bundle,
	view,
	room,
	onChangeAvatar,
}: ClockScreenProps & { onChangeAvatar?: () => void }) {
	const s = useThemedStyles(createStyles);
	const away = useAwayIds(bundle.participants, bundle.viewerId);
	const { t, locale, copy, teams } = useClockCopy();
	const { state } = bundle;
	const mine = view.myPendingTeam ?? view.myTeam;
	const canPick = !view.isWatcher;
	return (
		<View style={s.grid}>
			{Array.from({ length: state.teamCount }, (_, team) => team).map(
				(team) => {
					const ids = [
						...view.teamMembers(team),
						...state.pending
							.filter((p) => p.team === team)
							.map((p) => p.participantId),
					];
					const selected = mine === team;
					const names = ids.map((id) =>
						id === bundle.viewerId
							? fmt(copy.lobby.you, { name: view.name(id) })
							: away.has(id)
								? `${view.name(id)} · ${t.common.session.away}`
								: view.name(id),
					);
					return (
						<Pressable
							key={team}
							accessibilityRole="button"
							accessibilityState={{
								selected,
								disabled: !canPick || room.pending !== null,
							}}
							accessibilityLabel={`${teams.team(team)}, ${plural(locale, ids.length, copy.lobby.teamCount)}${names.length ? `: ${names.join(", ")}` : ""}`}
							disabled={!canPick || room.pending !== null}
							onPress={() => {
								if (selected) return onChangeAvatar?.();
								haptics.selectionChanged();
								void room.pickTeam(team);
							}}
							style={[s.team, selected && s.teamSelected]}
							testID={`clock-team-${team}`}
						>
							<View style={s.teamHead}>
								<TeamChip label={teams.team(team)} />
								<AppText variant="caption">
									{plural(locale, ids.length, copy.lobby.teamCount)}
								</AppText>
							</View>
							{names.map((name, index) => {
								const player = bundle.participants.find(
									(p) => p._id === ids[index],
								);
								return (
									<View key={ids[index]} style={styles.player}>
										<Avatar
											name={player?.displayName ?? name}
											avatar={player?.avatar}
											hue={player?.hue}
											size={28}
										/>
										<AppText variant="body" style={styles.grow}>
											{name}
										</AppText>
									</View>
								);
							})}
							{canPick && !selected ? (
								<AppText variant="control" style={s.join}>
									{room.pending === `team-${team}`
										? "…"
										: mine === undefined
											? fmt(copy.lobby.join, { team: teams.team(team) })
											: copy.lobby.switch}
								</AppText>
							) : null}
						</Pressable>
					);
				},
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	gap: { gap: spacing.xs },
	center: { alignItems: "center", gap: spacing.sm },
	centerText: { textAlign: "center" },
	actions: { flexDirection: "row", gap: spacing.sm, alignSelf: "stretch" },
	player: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
	grow: { flex: 1 },
	shrink: { flexShrink: 1 },
	stretch: { alignSelf: "stretch" },
});

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
		team: {
			flexGrow: 1,
			flexBasis: "45%",
			minWidth: 150,
			gap: spacing.sm,
			borderRadius: radius.lg,
			borderWidth: 1,
			borderColor: colors.border,
			backgroundColor: colors.surface,
			padding: spacing.md,
		},
		teamSelected: { borderWidth: 2, borderColor: colors.accent },
		teamHead: {
			flexDirection: "row",
			justifyContent: "space-between",
			alignItems: "center",
			gap: spacing.sm,
		},
		join: { color: colors.accent, marginTop: "auto" },
	});
