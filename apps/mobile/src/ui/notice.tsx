/**
 * An inline message: an error under a form, or a calm informational note.
 * A note can carry an icon, a title and one action beside its message.
 */
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { radius, spacing, type Tokens, useThemedStyles } from "../theme";
import { Button } from "./button";
import { AppText } from "./text";

type Props = {
	message: string | null | undefined;
	tone?: "error" | "info";
	icon?: ReactNode;
	title?: string;
	action?: { label: string; onPress: () => void };
};

export function Notice({
	message,
	tone = "error",
	icon,
	title,
	action,
}: Props) {
	const styles = useThemedStyles(createStyles);
	if (!message) return null;
	return (
		<View
			accessibilityLiveRegion="polite"
			accessibilityRole={tone === "error" ? "alert" : "text"}
			style={[styles.root, tone === "error" ? styles.error : styles.info]}
		>
			{icon}
			<View style={styles.text}>
				{title ? (
					<AppText variant="label" tone="default">
						{title}
					</AppText>
				) : null}
				<AppText variant="secondary" tone="default">
					{message}
				</AppText>
			</View>
			{action ? (
				<Button
					variant="plain"
					label={action.label}
					onPress={action.onPress}
					style={styles.action}
				/>
			) : null}
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		root: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			borderRadius: radius.md,
			paddingHorizontal: spacing.lg,
			paddingVertical: spacing.md,
		},
		text: { flex: 1, gap: spacing.xxs },
		action: { marginRight: -spacing.sm },
		error: { backgroundColor: colors.dangerDim },
		info: { backgroundColor: colors.accentDim },
	});
