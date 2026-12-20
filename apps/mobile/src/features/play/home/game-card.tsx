import { Pressable, StyleSheet, View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import {
	metrics,
	radius,
	spacing,
	useAccessibilityTextSize,
	useTokens,
} from "../../../theme";
import { Card } from "../../../ui/card";
import { Icon } from "../../../ui/icon";
import { AppText } from "../../../ui/text";
import { APP_GAMES, type AppGameType } from "../app-games";
import { GameArt } from "../game-art";

type Props = {
	id: AppGameType;
	title?: string;
	detail?: string;
	chip?: string;
	button?: string;
	start?: boolean;
	offline?: boolean;
	onPress: () => void;
	/** Shows a visible remove button; long press and VoiceOver offer it too. */
	remove?: () => void;
	testID: string;
};
export function GameCard({
	id,
	title,
	detail,
	chip,
	button,
	start,
	offline,
	onPress,
	remove,
	testID,
}: Props) {
	const { t } = useI18n();
	const colors = useTokens();
	const stacked = useAccessibilityTextSize();
	const home = t.common.home;
	const name = title ?? t.catalog[id].title;
	const caption = detail ?? home.taglines[id];
	const mode =
		id === "sudoku"
			? home.offline
			: id === "backgammon"
				? null
				: offline
					? home.needsInternet
					: home.online;
	const chips = start ? [] : chip ? [chip] : [home.players[id], mode];
	const card = (
		<Card
			testID={testID}
			onPress={onPress}
			onLongPress={remove}
			accessibilityLabel={[name, caption, ...chips, button]
				.filter(Boolean)
				.join(", ")}
			accessibilityActions={
				remove
					? [{ name: "remove", label: t.play.remove, onAction: remove }]
					: undefined
			}
			style={remove && styles.removable}
		>
			<View style={[styles.row, stacked && styles.stacked]}>
				<GameArt id={id} />
				<View style={styles.text}>
					<AppText variant="heading">{name}</AppText>
					<AppText variant="secondary">{caption}</AppText>
					{!start && (
						<View style={styles.chips}>
							{chips.map((value) =>
								value ? (
									<AppText
										key={value}
										variant="caption"
										tone="default"
										style={[styles.chip, { backgroundColor: colors.surface2 }]}
									>
										{value}
									</AppText>
								) : null,
							)}
						</View>
					)}
				</View>
				{button ? (
					<AppText
						variant="control"
						style={[
							styles.chip,
							{
								backgroundColor: colors[APP_GAMES[id].tintDim],
								flexShrink: 0,
								maxWidth: stacked ? "100%" : "36%",
							},
						]}
					>
						{button}
					</AppText>
				) : (
					!stacked &&
					!remove && (
						<Icon
							ios="chevron.right"
							android="chevron_right"
							size={16}
							color={colors.textFaint}
						/>
					)
				)}
			</View>
		</Card>
	);
	if (!remove) return card;
	return (
		<View>
			{card}
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={fmt(t.play.removeGameDetail, {
					game: name,
					detail: caption,
				})}
				onPress={remove}
				hitSlop={spacing.xs}
				testID={`${testID}-remove`}
				style={({ pressed }) => [
					styles.remove,
					pressed && { backgroundColor: colors.surfacePressed },
				]}
			>
				<Icon ios="xmark" android="close" size={16} color={colors.textMuted} />
			</Pressable>
		</View>
	);
}
const styles = StyleSheet.create({
	row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
	removable: { paddingRight: metrics.hitTarget + spacing.xs },
	remove: {
		position: "absolute",
		top: spacing.xs,
		right: spacing.xs,
		width: metrics.hitTarget,
		height: metrics.hitTarget,
		borderRadius: radius.pill,
		alignItems: "center",
		justifyContent: "center",
	},
	stacked: { flexDirection: "column", alignItems: "flex-start" },
	text: { flexGrow: 1, flexShrink: 1, gap: spacing.xxs },
	chips: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: spacing.xs,
		marginTop: spacing.xs,
	},
	chip: {
		borderRadius: radius.pill,
		overflow: "hidden",
		paddingHorizontal: spacing.sm,
		paddingVertical: spacing.xs,
		flexShrink: 1,
	},
});
