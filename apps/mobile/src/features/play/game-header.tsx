import { Stack } from "expo-router";
import { type ReactNode, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { useI18n } from "../../i18n";
import {
	metrics,
	radius,
	spacing,
	useAccessibilityTextSize,
	useTokens,
} from "../../theme";
import { Icon } from "../../ui/icon";
import { Screen } from "../../ui/screen";
import { AppText } from "../../ui/text";
import { APP_GAMES, type AppGameType } from "./app-games";
import { GameArt } from "./game-art";

export function GameScreen({
	id,
	title,
	detail,
	players,
	chips,
	onRules,
	children,
}: {
	id: AppGameType;
	title?: string;
	detail?: string;
	players?: string;
	/** Short facts under the pitch, such as player count and length. */
	chips?: readonly string[];
	onRules?: () => void;
	children: ReactNode;
}) {
	const { t } = useI18n();
	const colors = useTokens();
	const stacked = useAccessibilityTextSize();
	const game = APP_GAMES[id];
	const home = t.common.home;
	const [compact, setCompact] = useState(false);
	const [height, setHeight] = useState(120);
	const label = title ?? t.catalog[id].title;
	const options = useMemo(
		() => ({
			title: compact ? label : "",
			headerStyle: {
				backgroundColor: compact ? colors.bg : colors[game.tintDim],
			},
			headerShadowVisible: compact,
			headerTitle: () =>
				compact ? (
					<View style={styles.nav}>
						<GameArt id={id} size={28} />
						<AppText variant="heading" numberOfLines={1}>
							{label}
						</AppText>
					</View>
				) : null,
			headerRight: () => (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={home.rules}
					onPress={
						onRules ??
						(() => Alert.alert(t.catalog[id].title, t.catalog[id].description))
					}
					style={[
						styles.help,
						{
							borderColor: colors.borderStrong,
							backgroundColor: colors.surface,
						},
					]}
				>
					<Icon
						ios="questionmark"
						android="help_outline"
						size={20}
						color={colors.text}
					/>
				</Pressable>
			),
		}),
		[colors, compact, game, id, label, home.rules, onRules, t.catalog],
	);
	return (
		<>
			<Stack.Screen options={options} />
			<Screen onScrollOffset={(y) => setCompact(y >= height)}>
				<View
					onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
					testID={`header-${id}`}
					style={[
						styles.band,
						{ backgroundColor: colors[game.tintDim] },
						stacked && styles.stacked,
					]}
				>
					<GameArt id={id} size={stacked ? 64 : 88} />
					<View style={styles.copy}>
						<AppText variant="label" tone="default">
							{players ?? home.players[id]}
						</AppText>
						<AppText
							accessibilityRole="header"
							variant={label.length > 10 ? "title" : "display"}
						>
							{title ?? t.catalog[id].title}
						</AppText>
						<AppText variant="secondary">{detail ?? home.taglines[id]}</AppText>
						{chips?.length ? (
							<View style={styles.chips}>
								{chips.map((chip) => (
									<View
										key={chip}
										style={[styles.chip, { backgroundColor: colors.surface }]}
									>
										<AppText variant="caption" tone="default">
											{chip}
										</AppText>
									</View>
								))}
							</View>
						) : null}
					</View>
				</View>
				{children}
			</Screen>
		</>
	);
}
const styles = StyleSheet.create({
	nav: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
	band: {
		marginHorizontal: -metrics.screenGutter,
		marginTop: -spacing.lg,
		padding: metrics.screenGutter,
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
	},
	stacked: { flexDirection: "column", alignItems: "flex-start" },
	copy: { flexShrink: 1, flexGrow: 1, gap: spacing.xs },
	chips: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: spacing.xs,
		marginTop: spacing.xxs,
	},
	chip: {
		borderRadius: radius.pill,
		paddingHorizontal: spacing.sm,
		paddingVertical: spacing.xxs,
	},
	help: {
		width: 44,
		height: 44,
		borderRadius: 22,
		borderWidth: 1,
		alignItems: "center",
		justifyContent: "center",
	},
});
