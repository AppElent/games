/** How to play from the Sudoku home: the goal, a move, how a puzzle ends, and each game type. */
import { SUDOKU_VARIANTS } from "@arcadeclub/core/sudoku";
import { StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Sheet } from "../../../ui/sheet";
import { AppText } from "../../../ui/text";
import { GuideLines, GuideSection, GuideSteps } from "../../play/guide-parts";

export function SudokuRulesSheet({
	open,
	onClose,
}: {
	open: boolean;
	onClose: () => void;
}) {
	const { t } = useI18n();
	const copy = t.games.sudoku;
	const r = copy.rules;
	return (
		<Sheet
			open={open}
			title={r.heading}
			onClose={onClose}
			closeTestID="sudoku-rules-close"
		>
			<GuideSection heading={r.goalHeading}>
				<GuideLines lines={[r.goal]} />
			</GuideSection>
			<GuideSection heading={r.turnHeading}>
				<GuideSteps
					steps={[r.turn.select, r.turn.place, r.turn.notes, r.turn.fix]}
					tint="accent"
				/>
			</GuideSection>
			<GuideSection heading={r.endHeading}>
				<GuideLines
					lines={[r.end.solved, r.end.pause, r.end.hint, r.end.saved]}
				/>
			</GuideSection>
			<GuideSection heading={r.variantsHeading}>
				{SUDOKU_VARIANTS.map((variant) => (
					<View key={variant} style={styles.variant} accessible>
						<AppText variant="body">{copy.variant[variant]}</AppText>
						<AppText variant="secondary">{r.variants[variant]}</AppText>
					</View>
				))}
			</GuideSection>
		</Sheet>
	);
}

const styles = StyleSheet.create({
	variant: { gap: spacing.xxs },
});
