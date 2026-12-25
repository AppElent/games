import {
	type GameResult,
	resultStat,
	resultSummary,
} from "@arcadeclub/core/game-result";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
	AccessibilityInfo,
	Animated,
	Share,
	StyleSheet,
	useAnimatedValue,
	View,
} from "react-native";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { haptics } from "../../../feedback/haptics";
import { useI18n } from "../../../i18n";
import { bestEffort } from "../../../observability/report";
import { cardColors, spacing } from "../../../theme";
import { Button } from "../../../ui/button";
import { AppText } from "../../../ui/text";
import { Avatar } from "../avatar/avatar";

export function ResultScreen({
	result,
	feltShare,
	children,
}: {
	result: GameResult;
	feltShare?: (label: string, share: () => void) => ReactNode;
	children?: ReactNode;
}) {
	const { t } = useI18n();
	const overview = useQuery(api.profile.overview, result.daily ? "skip" : {});
	const stat = resultStat(t, result.game, overview?.stats);
	const share = () =>
		bestEffort(Share.share({ message: resultSummary(t, result) }));
	const progress = useAnimatedValue(0);
	const [quiet, setQuiet] = useState<boolean | null>(null);
	useEffect(() => {
		let active = true;
		void AccessibilityInfo.isReduceMotionEnabled().then(
			(value) => {
				if (active) setQuiet(value);
			},
			() => {
				if (active) setQuiet(true);
			},
		);
		return () => {
			active = false;
		};
	}, []);
	const celebrated = useRef(false);
	useEffect(() => {
		if (quiet === null) return;
		if (result.celebrate && !quiet && !celebrated.current) {
			celebrated.current = true;
			haptics.gameWon();
		}
		const animation = Animated.timing(progress, {
			toValue: 1,
			duration: quiet ? 150 : 220,
			useNativeDriver: true,
		});
		animation.start();
		return () => animation.stop();
	}, [progress, quiet, result.celebrate]);
	return (
		<Animated.View
			style={[
				styles.body,
				{
					opacity: progress,
					transform: [
						{
							translateY: progress.interpolate({
								inputRange: [0, 1],
								outputRange: [quiet ? 0 : 24, 0],
							}),
						},
					],
				},
			]}
		>
			<View style={styles.head}>
				{result.winners?.map((player) => (
					<Avatar key={player.id ?? player.name} {...player} size={40} />
				))}
				<AppText
					testID="results-winners"
					variant="title"
					accessibilityRole="header"
					style={[styles.title, feltShare && styles.felt]}
				>
					{result.title}
				</AppText>
			</View>
			{stat ? (
				<AppText
					variant="secondary"
					style={[styles.title, feltShare && styles.felt]}
				>
					{t.catalog[result.game].title} · {stat}
				</AppText>
			) : null}
			{children}
			{feltShare
				? feltShare(t.common.endScreen.shareResult, share)
				: !result.daily && (
						<Button
							variant="secondary"
							label={t.common.endScreen.shareResult}
							onPress={share}
						/>
					)}
		</Animated.View>
	);
}
const styles = StyleSheet.create({
	felt: { color: cardColors.ivory },
	body: { gap: spacing.md },
	head: {
		flexDirection: "row",
		flexWrap: "wrap",
		alignItems: "center",
		justifyContent: "center",
		gap: spacing.sm,
	},
	title: { textAlign: "center", flexShrink: 1 },
});
