/**
 * The game tables' toast: a short message on a dark chip, the same in both
 * schemes. An `alert` is a table's error, which the caller floats with
 * `style` (or a wrapper that fades it) where it covers nothing the player
 * needs. An `info` toast is calm
 * and sits in the screen's flow, as the first-game coach's tips do, with
 * `actions` as its buttons.
 */
import {
	Pressable,
	type StyleProp,
	StyleSheet,
	View,
	type ViewStyle,
} from "react-native";
import { cardColors, metrics, radius, spacing } from "../theme";
import { AppText } from "./text";

export type ToastAction = {
	label: string;
	onPress: () => void;
	/** The main action gets the gold fill; the others are plain text. */
	primary?: boolean;
	testID?: string;
};

export function Toast({
	tone = "alert",
	message,
	actions,
	maxFontSizeMultiplier,
	style,
	testID,
}: {
	tone?: "alert" | "info";
	message: string;
	actions?: readonly ToastAction[];
	maxFontSizeMultiplier?: number;
	style?: StyleProp<ViewStyle>;
	testID?: string;
}) {
	const alert = tone === "alert";
	return (
		<View
			style={[styles.root, alert ? styles.alert : styles.info, style]}
			accessibilityRole={alert ? "alert" : undefined}
			accessibilityLiveRegion={alert ? "assertive" : undefined}
			testID={testID}
		>
			<AppText
				variant="secondary"
				maxFontSizeMultiplier={maxFontSizeMultiplier}
				style={styles.text}
			>
				{message}
			</AppText>
			{actions?.length ? (
				<View style={styles.actions}>
					{actions.map((action) => (
						<Pressable
							key={action.label}
							accessibilityRole="button"
							onPress={action.onPress}
							style={({ pressed }) => [
								styles.action,
								action.primary && styles.primary,
								pressed && styles.pressed,
							]}
							testID={action.testID}
						>
							<AppText
								variant="secondary"
								maxFontSizeMultiplier={maxFontSizeMultiplier}
								style={action.primary ? styles.primaryLabel : styles.label}
							>
								{action.label}
							</AppText>
						</Pressable>
					))}
				</View>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	root: {
		alignSelf: "center",
		gap: spacing.sm,
		paddingHorizontal: spacing.lg,
		paddingVertical: spacing.sm,
		borderRadius: radius.md,
		backgroundColor: cardColors.panel,
		borderWidth: 1,
	},
	alert: { borderColor: cardColors.alert },
	info: { alignSelf: "stretch", borderColor: cardColors.ivoryLine },
	text: { color: cardColors.ivory },
	actions: {
		flexDirection: "row",
		justifyContent: "flex-end",
		gap: spacing.sm,
	},
	action: {
		minHeight: metrics.hitTarget,
		justifyContent: "center",
		paddingHorizontal: spacing.md,
		borderRadius: radius.md,
	},
	primary: { backgroundColor: cardColors.gold },
	pressed: { opacity: 0.7 },
	label: { color: cardColors.ivoryMuted, fontWeight: "700" },
	primaryLabel: { color: cardColors.onGold, fontWeight: "700" },
});
