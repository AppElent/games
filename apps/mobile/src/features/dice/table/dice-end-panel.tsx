/** The end of any dice game: who won, everyone's final standing, and what next. */
import { diceSeatName, winnerTitle } from "@arcadeclub/core/dice/table-view";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { metrics, spacing } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { AppText } from "../../../ui/text";
import { ResultScreen } from "../../profile/results/result-screen";
import type { DiceTableBundle, DiceTableControls } from "./use-dice-table";

export function DiceEndPanel({
	table,
	winners,
	rows,
	heading,
	controls,
}: {
	table: DiceTableBundle;
	winners: readonly number[];
	/** What the standings rank by; "Standings" unless the game says otherwise. */
	heading?: string;
	/** Best first: each seat with what it finished on, in words. */
	rows: ReadonlyArray<{ seat: number; value: string }>;
	controls: DiceTableControls;
}) {
	const router = useRouter();
	const { t } = useI18n();
	const dice = t.games.dice;
	const you = table.you;
	const won = you !== null && winners.includes(you);
	const title = winnerTitle(dice, table, winners);

	useEffect(() => {
		AccessibilityInfo.announceForAccessibility(title);
	}, [title]);

	return (
		<Card testID="dice-end">
			<ResultScreen
				result={{
					game: "dice-games",
					title,
					celebrate: won && winners.length === 1,
					winners: winners.map((seat) => ({
						id: String(seat),
						avatar: table.seats[seat]?.avatar,
						hue: table.seats[seat]?.hue,
						name: diceSeatName(dice, { ...table, you: null }, seat),
					})),
				}}
			>
				<AppText variant="label">
					{(heading ?? dice.table.standings).toUpperCase()}
				</AppText>
				{rows.map(({ seat, value }) => (
					<View key={seat} style={styles.standing}>
						<AppText variant="body" numberOfLines={1} style={styles.flex}>
							{diceSeatName(dice, table, seat)}
						</AppText>
						<AppText variant="heading">{value}</AppText>
					</View>
				))}
				{you !== null ? (
					<Button
						label={dice.table.playAgain}
						busy={controls.pending}
						onPress={controls.rematch}
						testID="dice-rematch"
					/>
				) : (
					<AppText variant="secondary">{dice.table.waitingRematch}</AppText>
				)}
				<Button
					variant="secondary"
					label={dice.table.newGame}
					onPress={() => router.dismissTo("/dice")}
					testID="dice-new-game"
				/>
			</ResultScreen>
		</Card>
	);
}

const styles = StyleSheet.create({
	standing: {
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
		minHeight: metrics.hitTarget,
	},
	flex: { flex: 1 },
});
