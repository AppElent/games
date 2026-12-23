/**
 * The pieces a front door's How to play sheet is built from: a headed section,
 * and numbered steps like the party landing pages' "How a game goes".
 */
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { radius, spacing, type Tokens, useTokens } from "../../theme";
import { AppText } from "../../ui/text";

export function GuideSection({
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

export function GuideSteps({
	steps,
	tint,
}: {
	steps: readonly string[];
	tint: keyof Tokens;
}) {
	const tokens = useTokens();
	return steps.map((step, index) => (
		<View key={step} style={styles.step} accessible>
			<View style={[styles.number, { backgroundColor: tokens[tint] }]}>
				<AppText variant="label" style={{ color: tokens.bg }}>
					{String(index + 1)}
				</AppText>
			</View>
			<AppText variant="secondary" tone="default" style={styles.stepText}>
				{step}
			</AppText>
		</View>
	));
}

export function GuideLines({ lines }: { lines: readonly string[] }) {
	return lines.map((line) => (
		<AppText key={line} variant="secondary" tone="default">
			{line}
		</AppText>
	));
}

const styles = StyleSheet.create({
	section: { gap: spacing.sm },
	step: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
	number: {
		width: 24,
		height: 24,
		borderRadius: radius.pill,
		alignItems: "center",
		justifyContent: "center",
	},
	stepText: { flex: 1 },
});
