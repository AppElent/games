/** One switch with its name and, where the name is not enough, what it does. */
import type { ReactNode } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { metrics, spacing, useTokens } from "../theme";
import { AppText } from "./text";

export function SwitchRow({
	label,
	hint,
	value,
	disabled,
	onChange,
	leading,
	testID,
}: {
	label: string;
	hint?: string;
	value: boolean;
	disabled?: boolean;
	onChange: (on: boolean) => void;
	/** A picture before the text, hidden from screen readers. */
	leading?: ReactNode;
	testID: string;
}) {
	const tokens = useTokens();
	return (
		<View style={styles.row}>
			{leading ? (
				<View
					accessible={false}
					importantForAccessibility="no-hide-descendants"
					accessibilityElementsHidden
				>
					{leading}
				</View>
			) : null}
			<View style={styles.text}>
				<AppText variant="body">{label}</AppText>
				{hint ? <AppText variant="caption">{hint}</AppText> : null}
			</View>
			<Switch
				accessibilityLabel={label}
				accessibilityHint={hint}
				value={value}
				disabled={disabled}
				trackColor={{ true: tokens.accent }}
				onValueChange={onChange}
				style={styles.toggle}
				testID={testID}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	row: {
		minHeight: metrics.hitTarget,
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
	},
	text: { flex: 1, gap: spacing.xxs },
	// React Native pins the iOS switch to the top of its row.
	toggle: { alignSelf: "center" },
});
