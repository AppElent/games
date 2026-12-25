/** A titled card of `PersonRow`s, edge to edge. */
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { radius, spacing } from "../../../theme";
import { Card } from "../../../ui/card";
import { AppText } from "../../../ui/text";

export function PeopleList({
	title,
	children,
}: {
	title?: string;
	children: ReactNode;
}) {
	return (
		<View style={styles.section}>
			{title ? (
				<AppText variant="label" accessibilityRole="header">
					{title.toUpperCase()}
				</AppText>
			) : null}
			<Card style={styles.list}>{children}</Card>
		</View>
	);
}

const styles = StyleSheet.create({
	section: { gap: spacing.sm },
	list: { padding: 0, gap: 0, overflow: "hidden", borderRadius: radius.lg },
});
