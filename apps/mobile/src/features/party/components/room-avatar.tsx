/**
 * A player's disc in a party room: their initial on a stable hue from their
 * name, the design's fallback until picked avatars (APP-1233) ship. The name
 * beside it carries the meaning, so the disc is hidden from screen readers.
 */
import {
	ROOM_AVATAR_INK,
	ROOM_HUE_FILL,
	roomHue,
	roomInitial,
} from "@arcadeclub/core/room-avatar";
import { StyleSheet, View } from "react-native";
import { radius } from "../../../theme";
import { AppText } from "../../../ui/text";

export function RoomAvatar({
	name,
	size = 32,
}: {
	name: string;
	size?: number;
}) {
	const hue = roomHue(name);
	return (
		<View
			testID={`room-avatar-${hue}`}
			accessible={false}
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			style={[
				styles.disc,
				{ width: size, height: size, backgroundColor: ROOM_HUE_FILL[hue] },
			]}
		>
			<AppText
				variant={size >= 40 ? "heading" : "control"}
				maxFontSizeMultiplier={1}
				style={{ color: ROOM_AVATAR_INK }}
			>
				{roomInitial(name)}
			</AppText>
		</View>
	);
}

const styles = StyleSheet.create({
	disc: {
		borderRadius: radius.pill,
		alignItems: "center",
		justifyContent: "center",
	},
});
