import { HUE_FILL, PLAYER_HUES } from "@arcadeclub/core/avatars";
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
	const burst = useAnimatedValue(0);
	const [quiet, setQuiet] = useState<boolean | null>(null);
	useEffect(() => {
		let active = true;
		const subscription = AccessibilityInfo.addEventListener(
			"reduceMotionChanged",
			(value) => {
				active = false;
				setQuiet(value);
			},
		);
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
			subscription.remove();
		};
	}, []);
	const celebrated = useRef(false);
	useEffect(() => {
		if (quiet === null) return;
		if (result.celebrate && !celebrated.current) {
			celebrated.current = true;
			// The winning move or solved puzzle already gives feedback in these games.
			if (result.game !== "backgammon" && result.game !== "sudoku")
				haptics.gameWon();
		}
		const animation = Animated.timing(progress, {
			toValue: 1,
			duration: quiet ? 150 : 220,
			useNativeDriver: true,
		});
		animation.start();
		return () => animation.stop();
	}, [progress, quiet, result.celebrate, result.game]);
	useEffect(() => {
		if (quiet !== false || !result.celebrate) return;
		const animation = Animated.timing(burst, {
			toValue: 1,
			duration: 1000,
			useNativeDriver: true,
		});
		animation.start();
		return () => animation.stop();
	}, [quiet, burst, result.celebrate]);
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
				{quiet === false &&
					result.celebrate &&
					PLAYER_HUES.map((hue, i) => (
						<Animated.View
							key={hue}
							pointerEvents="none"
							style={{
								position: "absolute",
								width: 6,
								height: 10,
								left: `${10 + i * 16}%`,
								backgroundColor: HUE_FILL[hue],
								opacity: burst.interpolate({
									inputRange: [0, 0.12, 0.75, 1],
									outputRange: [0, 1, 1, 0],
								}),
								transform: [
									{
										translateY: burst.interpolate({
											inputRange: [0, 0.3, 1],
											outputRange: [0, -24 - (i % 3) * 8, 36],
										}),
									},
									{
										rotate: burst.interpolate({
											inputRange: [0, 1],
											outputRange: ["0deg", "300deg"],
										}),
									},
								],
							}}
						/>
					))}
				{result.winners?.map((player) => (
					<Animated.View
						key={player.id ?? player.name}
						style={
							quiet === false && result.celebrate
								? {
										transform: [
											{
												scale: burst.interpolate({
													inputRange: [0, 0.2, 0.4, 1],
													outputRange: [1, 1.08, 1, 1],
												}),
											},
										],
									}
								: undefined
						}
					>
						<Avatar {...player} size={40} />
					</Animated.View>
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
			{result.finalScore && (
				<AppText variant="heading" style={styles.title}>
					{result.finalScore}
				</AppText>
			)}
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
