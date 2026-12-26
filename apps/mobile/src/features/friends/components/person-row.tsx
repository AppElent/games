/**
 * One person in a friends list: avatar, name, a detail line, and the row's
 * actions on the right. Rows after the first draw a hairline above.
 */
import type { AvatarMotif, PlayerHue } from "@arcadeclub/core/avatars";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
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
	testID,
}: {
	person: Person;
	detail?: string;
	/** The first row in its list, without a line above. */
	first: boolean;
	children?: ReactNode;
	testID?: string;
}) {
	const tokens = useTokens();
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
			<View style={styles.text} accessible>
				<AppText variant="body" numberOfLines={1}>
					{person.name}
				</AppText>
				{detail ? <AppText variant="caption">{detail}</AppText> : null}
			</View>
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
	actions: {
		flexWrap: "wrap",
		marginLeft: "auto",
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.xs,
	},
});
