import { gameArt } from "@arcadeclub/core/game-art";
import { View } from "react-native";
import { SvgXml } from "react-native-svg";
import { useTokens } from "../../theme";
import { APP_GAMES, type AppGameType } from "./app-games";

export function GameArt({ id, size = 64 }: { id: AppGameType; size?: number }) {
	const colors = useTokens();
	return (
		<View
			testID={`art-${id}`}
			accessible={false}
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			style={{
				width: size,
				height: size,
				borderRadius: 14,
				overflow: "hidden",
				backgroundColor: colors[APP_GAMES[id].tintDim],
			}}
		>
			<SvgXml xml={gameArt[id]} width={size} height={size} />
		</View>
	);
}
