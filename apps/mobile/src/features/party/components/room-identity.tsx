import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { Card } from "../../../ui/card";
import { AppText } from "../../../ui/text";
import { readGuestIdentity } from "../../players/identity/use-player-identity";
import { Avatar } from "../../profile/avatar/avatar";
import { AvatarPickerSheet } from "../../profile/avatar/avatar-picker-sheet";
import type { RoomPlayer } from "./room-header";

export function useRoomIdentity(player?: RoomPlayer) {
	const [open, setOpen] = useState(false);
	const { t } = useI18n();
	const colors = useTokens();
	const change = () => setOpen(true);
	const label = t.profile.me.changeAvatar;
	return {
		change,
		label,
		card: player ? (
			<Card>
				<Pressable
					testID="room-identity"
					accessibilityRole="button"
					onPress={change}
					style={styles.row}
				>
					<Avatar
						name={player.displayName}
						avatar={player.avatar}
						hue={player.hue}
						size={52}
					/>
					<View style={styles.name}>
						<AppText variant="caption">
							{t.games.quiz.playerView.youAreIn}
						</AppText>
						<AppText variant="heading">{player.displayName}</AppText>
					</View>
					<AppText
						variant="control"
						style={{ color: colors.accent, flexShrink: 1 }}
					>
						{label}
					</AppText>
				</Pressable>
			</Card>
		) : null,
		picker:
			player && open ? (
				<AvatarPickerSheet
					open
					name={player.displayName}
					avatar={player.avatar ?? null}
					hue={player.hue ?? null}
					guestId={readGuestIdentity().id}
					onClose={() => setOpen(false)}
				/>
			) : null,
	};
}
const styles = StyleSheet.create({
	row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
	name: { flex: 1 },
});
