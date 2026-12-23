/**
 * How to play from Card Club's or Dice Club's front door: what the club plays,
 * how a table works, and every game, each opening the rules sheet its setup
 * screen shows. The game's sheet opens over this one, so closing it comes back.
 */
import { type ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";
import { spacing, useTokens } from "../../theme";
import { Card } from "../../ui/card";
import { Icon } from "../../ui/icon";
import { Sheet } from "../../ui/sheet";
import { AppText } from "../../ui/text";
import { APP_GAMES } from "./app-games";
import { GuideSection, GuideSteps } from "./guide-parts";

export type ClubGuideCopy = {
	heading: string;
	kindHeading: string;
	kind: string;
	tableHeading: string;
	steps: { pick: string; opponents: string; seats: string; start: string };
	gamesHeading: string;
	gamesHint: string;
};

export function ClubGuideSheet<Id extends string>({
	club,
	copy,
	games,
	open,
	onClose,
	rules,
}: {
	club: "card-games" | "dice-games";
	copy: ClubGuideCopy;
	games: readonly { id: Id; name: string; blurb: string }[];
	open: boolean;
	onClose: () => void;
	/** The game's own rules sheet, drawn while that game is picked. */
	rules: (id: Id, open: boolean, onClose: () => void) => ReactNode;
}) {
	const tokens = useTokens();
	const [picked, setPicked] = useState<Id | null>(null);
	const { pick, opponents, seats, start } = copy.steps;
	return (
		<Sheet
			open={open}
			title={copy.heading}
			onClose={() => {
				setPicked(null);
				onClose();
			}}
			closeTestID="club-guide-close"
		>
			<GuideSection heading={copy.kindHeading}>
				<AppText variant="secondary" tone="default">
					{copy.kind}
				</AppText>
			</GuideSection>
			<GuideSection heading={copy.tableHeading}>
				<GuideSteps
					steps={[pick, opponents, seats, start]}
					tint={APP_GAMES[club].tint}
				/>
			</GuideSection>
			<GuideSection heading={copy.gamesHeading}>
				<AppText variant="secondary">{copy.gamesHint}</AppText>
				{games.map((game) => (
					<Card
						key={game.id}
						onPress={() => setPicked(game.id)}
						accessibilityLabel={`${game.name}, ${game.blurb}`}
						testID={`club-guide-${game.id}`}
					>
						<View style={styles.row}>
							<View style={styles.grow}>
								<AppText variant="heading">{game.name}</AppText>
								<AppText variant="secondary">{game.blurb}</AppText>
							</View>
							<Icon
								ios="chevron.right"
								android="chevron_right"
								size={16}
								color={tokens.textMuted}
							/>
						</View>
					</Card>
				))}
			</GuideSection>
			{picked === null ? null : rules(picked, true, () => setPicked(null))}
		</Sheet>
	);
}

const styles = StyleSheet.create({
	row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
	grow: { flex: 1, gap: spacing.xxs },
});
