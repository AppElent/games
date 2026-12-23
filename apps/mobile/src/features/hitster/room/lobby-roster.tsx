/** The lobby's room code to share and who has joined so far. */
import { StyleSheet, View } from "react-native";
import { plural, useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { AppText } from "../../../ui/text";
import { Avatar } from "../../profile/avatar/avatar";
import { InviteQr } from "../../sessions/host/invite-qr";
import { shareInvite } from "../../sessions/host/share-invite";
import { useAwayIds } from "../../sessions/room/away-line";
import { webJoinUrl } from "../../sessions/session-links";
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
	const code = bundle.session.joinCode;
	return (
		<>
			{code ? (
				<Card>
					<View style={styles.section}>
						<AppText variant="label">
							{t.common.session.roomCode.toUpperCase()}
						</AppText>
						<AppText variant="code" selectable testID="hitster-room-code">
							{code}
						</AppText>
						<InviteQr value={webJoinUrl({ code }) ?? code} size={176} />
						<Button
							variant="secondary"
							label={t.games.hitster.hostView.shareCode}
							onPress={() =>
								void shareInvite(t, t.catalog.hitster.title, { code })
							}
							testID="hitster-share-code"
						/>
					</View>
				</Card>
			) : null}
			<Card>
				<View style={styles.section}>
					<AppText variant="label">
						{`${t.common.participants.heading} · ${plural(locale, players.length, t.common.session.players)}`.toUpperCase()}
					</AppText>
					{players.map((player) => (
						<View key={player._id} style={styles.player}>
							<Avatar
								name={player.displayName}
								avatar={player.avatar}
								hue={player.hue}
								size={28}
							/>
							<AppText variant="body" style={styles.playerName}>
								{player.displayName}
								{player.role === "host" ? ` · ${t.common.session.host}` : ""}
								{away.has(player._id) ? ` · ${t.common.session.away}` : ""}
							</AppText>
						</View>
					))}
				</View>
			</Card>
		</>
	);
}

const styles = StyleSheet.create({
	player: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
	playerName: { flex: 1 },
	section: { gap: spacing.sm },
});
