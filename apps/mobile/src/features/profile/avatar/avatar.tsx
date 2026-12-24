import {
	type AvatarMotif,
	avatarSvg,
	type PlayerHue,
	resolveAvatar,
} from "@arcadeclub/core/avatars";
import { useMemo } from "react";
import { View } from "react-native";
import { SvgXml } from "react-native-svg";

/**
 * A player's avatar: their motif on their hue, or the first letter of their
 * name on a hue picked from it when they chose none. Hidden from screen
 * readers: the name next to it says who it is.
 */
export function Avatar({
	name,
	avatar,
	hue,
	size = 32,
	testID,
}: {
	name: string;
	avatar?: AvatarMotif | null;
	hue?: PlayerHue | null;
	size?: number;
	testID?: string;
}) {
	const xml = useMemo(
		() => avatarSvg(resolveAvatar(name, { avatar, hue })),
		[name, avatar, hue],
	);
	return (
		<View
			testID={testID}
			accessible={false}
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			style={{ width: size, height: size }}
		>
			<SvgXml xml={xml} width={size} height={size} />
		</View>
	);
}
