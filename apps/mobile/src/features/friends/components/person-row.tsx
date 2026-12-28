/**
 * One person in a friends list: avatar, name, a detail line, and the row's
 * actions on the right. Rows after the first draw a hairline above. With
 * `onOpen` the name and detail are a link, the detail in the accent colour.
 */
import type { AvatarMotif, PlayerHue } from "@arcadeclub/core/avatars";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { spacing, useTokens } from "../../../theme";
import { AppText } from "../../../ui/text";
import { Avatar } from "../../profile/avatar/avatar";

export type Person = {
	name: string;
	avatar: AvatarMotif | null;
	hue: PlayerHue | null;
};

export function PersonRow({
	person,
	detail,
	first,
	children,
	onOpen,
	testID,
}: {
	person: Person;
	detail?: string;
	/** What tapping the name and detail opens. */
	onOpen?: () => void;
	/** The first row in its list, without a line above. */
	first: boolean;
	children?: ReactNode;
	testID?: string;
}) {
	const tokens = useTokens();
	const text = (detailColor?: string) => (
		<>
			<AppText variant="body" numberOfLines={1}>
				{person.name}
			</AppText>
			{detail ? (
				<AppText
					variant="caption"
					style={detailColor ? { color: detailColor, fontWeight: "700" } : null}
				>
					{detail}
				</AppText>
			) : null}
		</>
	);
	return (
		<View
			testID={testID}
			style={[
				styles.row,
				!first && {
					borderTopWidth: StyleSheet.hairlineWidth,
					borderTopColor: tokens.border,
				},
			]}
		>
			<Avatar
				name={person.name}
				avatar={person.avatar}
				hue={person.hue}
				size={36}
			/>
			{onOpen ? (
				<Pressable
					onPress={onOpen}
					accessibilityRole="link"
					accessibilityLabel={
						detail ? `${person.name}, ${detail}` : person.name
					}
					testID={testID ? `${testID}-open` : undefined}
					style={({ pressed }) => [styles.text, pressed && styles.pressed]}
				>
					{text(tokens.accent)}
				</Pressable>
			) : (
				<View style={styles.text} accessible>
					{text()}
				</View>
			)}
			{children ? <View style={styles.actions}>{children}</View> : null}
		</View>
	);
}

const styles = StyleSheet.create({
	row: {
		flexWrap: "wrap",
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
		paddingHorizontal: spacing.lg,
		paddingVertical: spacing.sm,
		minHeight: 56,
	},
	text: { flexGrow: 1, flexBasis: 120, gap: spacing.xxs },
	pressed: { opacity: 0.6 },
	actions: {
		flexWrap: "wrap",
		marginLeft: "auto",
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.xs,
	},
});
