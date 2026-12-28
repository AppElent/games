/** How backgammon is played here, laid out like the card and dice rules sheets. */
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Sheet } from "../../../ui/sheet";
import { AppText } from "../../../ui/text";
import { ShowTipsAgain } from "../../coach/coach-tip";

function Section({
	heading,
	children,
}: {
	heading: string;
	children: ReactNode;
}) {
	return (
		<View style={styles.section}>
			<AppText variant="label" accessibilityRole="header">
				{heading.toUpperCase()}
			</AppText>
			{children}
		</View>
	);
}

function Lines({ lines }: { lines: readonly string[] }) {
	return lines.map((line) => (
		<AppText key={line} variant="secondary" tone="default">
			{line}
		</AppText>
	));
}

export function BackgammonRulesSheet({
	open,
	onClose,
}: {
	open: boolean;
	onClose: () => void;
}) {
	const { t } = useI18n();
	const rules = t.games.backgammon.rules;
	return (
		<Sheet open={open} onClose={onClose} title={rules.heading}>
			<Section heading={rules.goalHeading}>
				<Lines lines={[rules.goal]} />
			</Section>
			<Section heading={rules.boardHeading}>
				<Lines lines={rules.board} />
			</Section>
			<Section heading={rules.turnHeading}>
				<Lines lines={rules.turn} />
			</Section>
			<Section heading={rules.hittingHeading}>
				<Lines lines={rules.hitting} />
			</Section>
			<Section heading={rules.bearingOffHeading}>
				<Lines lines={rules.bearingOff} />
			</Section>
			<Section heading={rules.cubeHeading}>
				<Lines lines={rules.cube} />
			</Section>
			<ShowTipsAgain game="backgammon" />
		</Sheet>
	);
}

const styles = StyleSheet.create({
	section: { gap: spacing.sm },
});
