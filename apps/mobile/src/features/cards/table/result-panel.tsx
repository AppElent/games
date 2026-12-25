/**
 * What covers the table when a round or the game ends. It lives inside the
 * table rather than in a Modal, so it can't race a sheet that is already open,
 * and the header stays reachable to read the rules or leave.
 */
import { seatName } from "@arcadeclub/core/cards/table-view";
import { useRouter } from "expo-router";
import { type ReactNode, useEffect } from "react";
import { AccessibilityInfo, ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "../../../i18n";
import { cardColors, radius, spacing } from "../../../theme";
import { ResultScreen } from "../../profile/results/result-screen";
import { FeltText, TableButton } from "./felt-ui";
import type { CardTableBundle, CardTableControls } from "./use-card-table";

/** The dimmed table with a panel on it. */
export function TablePanel({
	title,
	header,
	children,
	foot,
	testID,
}: {
	title: string;
	header?: ReactNode;
	children?: ReactNode;
	foot?: ReactNode;
	testID: string;
}) {
	const insets = useSafeAreaInsets();
	const quiet = useReducedMotion();
	useEffect(() => {
		AccessibilityInfo.announceForAccessibility(title);
	}, [title]);
	return (
		<Animated.View
			entering={quiet ? undefined : FadeIn.duration(220)}
			accessibilityViewIsModal
			style={[
				styles.backdrop,
				{
					paddingTop: insets.top + 56,
					paddingBottom: insets.bottom + spacing.lg,
				},
			]}
			testID={testID}
		>
			<View style={styles.panel}>
				<ScrollView
					style={styles.scroll}
					contentContainerStyle={styles.body}
					alwaysBounceVertical={false}
				>
					{header ?? (
						<FeltText
							variant="title"
							accessibilityRole="header"
							style={styles.title}
						>
							{title}
						</FeltText>
					)}
					{children}
				</ScrollView>
				{foot ? <View style={styles.foot}>{foot}</View> : null}
			</View>
		</Animated.View>
	);
}

/** The final table: the winner, standings and next actions. */
export function EndPanel({
	table,
	winners,
	title,
	controls,
	children,
}: {
	table: CardTableBundle;
	winners: readonly number[];
	title: string;
	controls: CardTableControls;
	children?: ReactNode;
}) {
	const router = useRouter();
	const { t } = useI18n();
	const cards = t.games.cards;
	const won = table.you !== null && winners.includes(table.you);
	return (
		<View style={StyleSheet.absoluteFill}>
			<TablePanel
				title={title}
				testID="cards-end"
				header={
					<ResultScreen
						feltShare={(label, share) => (
							<TableButton ghost label={label} onPress={share} />
						)}
						result={{
							game: "card-games",
							title,
							celebrate: won && winners.length === 1,
							winners: winners.map((seat) => ({
								id: String(seat),
								avatar: table.seats[seat]?.avatar,
								hue: table.seats[seat]?.hue,
								name: seatName(cards, { ...table, you: null }, seat),
							})),
						}}
					/>
				}
				foot={
					<>
						{table.you !== null ? (
							<TableButton
								label={cards.table.playAgain}
								onPress={controls.rematch}
								disabled={controls.pending}
								testID="cards-rematch"
							/>
						) : (
							<FeltText variant="secondary" muted style={styles.waiting}>
								{cards.table.waitingRematch}
							</FeltText>
						)}
						<TableButton
							ghost
							label={cards.table.newGame}
							onPress={() => router.dismissTo("/cards")}
							testID="cards-other-games"
						/>
					</>
				}
			>
				{children}
			</TablePanel>
		</View>
	);
}

const styles = StyleSheet.create({
	backdrop: {
		...StyleSheet.absoluteFill,
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: spacing.lg,
		backgroundColor: cardColors.scrim,
	},
	panel: {
		width: "100%",
		maxWidth: 480,
		maxHeight: "100%",
		borderRadius: radius.xl,
		backgroundColor: cardColors.panel,
		borderWidth: 1,
		borderColor: cardColors.goldSoft,
		overflow: "hidden",
	},
	scroll: { flexGrow: 0 },
	body: { padding: spacing.xl, gap: spacing.md },
	title: { textAlign: "center", color: cardColors.gold },
	foot: {
		padding: spacing.lg,
		gap: spacing.sm,
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: cardColors.line,
	},
	waiting: { textAlign: "center" },
});
