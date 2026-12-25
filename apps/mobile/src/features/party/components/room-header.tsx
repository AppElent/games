import type { AvatarMotif, PlayerHue } from "@arcadeclub/core/avatars";
import { StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { metrics, spacing, useTokens } from "../../../theme";
import { AppText } from "../../../ui/text";
import { APP_GAMES } from "../../play/app-games";
import { GameArt } from "../../play/game-art";
import { Avatar } from "../../profile/avatar/avatar";

export type RoomPlayer = {
	displayName: string;
	avatar?: AvatarMotif | null;
	hue?: PlayerHue | null;
};

/** Compact R1 band. Native navigation keeps the room's own menu and back action. */
export function RoomHeader({
	id,
	player,
	detail,
	score,
}: {
	id: "hitster" | "beat-the-clock";
	player?: RoomPlayer;
	detail: string;
	score?: string;
}) {
	const { t } = useI18n();
	const colors = useTokens();
	return (
		<View
			testID={`header-${id}`}
			style={[styles.band, { backgroundColor: colors[APP_GAMES[id].tintDim] }]}
		>
			<GameArt id={id} size={44} />
			<View style={styles.copy}>
				<AppText variant="heading" accessibilityRole="header">
					{t.catalog[id].title}
				</AppText>
				{detail ? (
					<AppText
						variant="caption"
						tone="default"
						testID={id === "hitster" ? "hitster-status" : undefined}
					>
						{detail}
					</AppText>
				) : null}
			</View>
			<View style={styles.end}>
				{player ? (
					<Avatar
						name={player.displayName}
						avatar={player.avatar}
						hue={player.hue}
						size={36}
						testID="room-avatar"
					/>
				) : null}
				{score ? (
					<AppText variant="caption" tone="default">
						{score}
					</AppText>
				) : null}
			</View>
		</View>
	);
}
const styles = StyleSheet.create({
	band: {
		marginHorizontal: -metrics.screenGutter,
		marginTop: -spacing.lg,
		paddingHorizontal: metrics.screenGutter,
		paddingVertical: spacing.md,
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
	},
	copy: { flex: 1, gap: spacing.xxs },
	end: { alignItems: "center", gap: spacing.xxs },
});
