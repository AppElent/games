/** The lobby's room code to share and who has joined so far. */
import { Pressable, StyleSheet, View } from "react-native";
import { plural, useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Card } from "../../../ui/card";
import { AppText } from "../../../ui/text";
import { useRoomIdentity } from "../../party/components/room-identity";
import { RoomInvite } from "../../party/components/room-invite";
import { Avatar } from "../../profile/avatar/avatar";
import { useAwayIds } from "../../sessions/room/away-line";
import { type HitsterBundle, lobbyPlayers } from "./room-view";

export function LobbyRoster({
	bundle,
	viewerId,
}: {
	bundle: HitsterBundle;
	viewerId: string;
}) {
	const { t, locale } = useI18n();
	const players = lobbyPlayers(bundle);
	const away = useAwayIds(players, viewerId);
	const identity = useRoomIdentity(players.find((p) => p._id === viewerId));
	const code = bundle.session.joinCode;
	return (
		<>
			{identity.picker}
			{bundle.session.hostParticipantId !== viewerId ? identity.card : null}
			{code && bundle.session.hostParticipantId === viewerId ? (
				<RoomInvite code={code} sessionId={bundle.session._id} music />
			) : null}
			<Card>
				<View style={styles.section}>
					<AppText variant="label">
						{`${t.common.participants.heading} · ${plural(locale, players.length, t.common.session.players)}`.toUpperCase()}
					</AppText>
					{code && bundle.session.hostParticipantId !== viewerId ? (
						<AppText variant="caption" selectable>
							{code}
						</AppText>
					) : null}
					{players.map((player) => (
						<Pressable
							key={player._id}
							style={styles.player}
							disabled={player._id !== viewerId}
							accessible={player._id === viewerId}
							accessibilityRole="button"
							accessibilityHint={identity.label}
							onPress={identity.change}
						>
							<Avatar
								name={player.displayName}
								avatar={player.avatar}
								hue={player.hue}
								size={28}
								testID={`player-avatar-${player._id}`}
							/>
							<AppText variant="body" style={styles.grow}>
								{player.displayName}
								{player.role === "host" ? ` · ${t.common.session.host}` : ""}
								{away.has(player._id) ? ` · ${t.common.session.away}` : ""}
							</AppText>
						</Pressable>
					))}
				</View>
			</Card>
		</>
	);
}

const styles = StyleSheet.create({
	section: { gap: spacing.sm },
	actions: { flexDirection: "row", gap: spacing.sm, alignSelf: "stretch" },
	player: {
		minHeight: 44,
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
	},
	grow: { flex: 1 },
});
