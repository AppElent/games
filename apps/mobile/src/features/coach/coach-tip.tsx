/**
 * A first-game tip, styled as an info notice. It sits in the screen's flow,
 * under the board and dice, so it never covers them. Android reads it through
 * the live region; iOS has no live regions, so the tip is announced as it
 * appears.
 */
import type { CoachGame } from "@arcadeclub/core/coach";
import { useEffect, useState } from "react";
import {
	AccessibilityInfo,
	type StyleProp,
	StyleSheet,
	View,
	type ViewStyle,
} from "react-native";
import { useI18n } from "../../i18n";
import { radius, spacing, type Tokens, useThemedStyles } from "../../theme";
import { Button } from "../../ui/button";
import { AppText } from "../../ui/text";
import { resetCoachTips } from "./use-coach";

export function CoachTip({
	text,
	onDismiss,
	onSkip,
	style,
}: {
	text: string | null;
	onDismiss: () => void;
	onSkip: () => void;
	/** Laid over the tip itself, such as a solid fill on a card table's felt. */
	style?: StyleProp<ViewStyle>;
}) {
	const { t } = useI18n();
	const coach = t.common.coach;
	const styles = useThemedStyles(createStyles);

	useEffect(() => {
		if (text)
			AccessibilityInfo.announceForAccessibility(`${coach.label}: ${text}`);
	}, [text, coach.label]);

	return (
		<View accessibilityLiveRegion="polite" testID="coach-tip-region">
			{text ? (
				<View style={[styles.root, style]} testID="coach-tip">
					<AppText variant="secondary" tone="default" accessibilityRole="text">
						{`${coach.label}: ${text}`}
					</AppText>
					<View style={styles.actions}>
						<Button
							variant="plain"
							compact
							label={coach.skip}
							onPress={onSkip}
							testID="coach-skip"
						/>
						<Button
							variant="secondary"
							compact
							label={coach.dismiss}
							onPress={onDismiss}
							testID="coach-dismiss"
						/>
					</View>
				</View>
			) : null}
		</View>
	);
}

/** "Show tips again", for the rules sheet of a game the coach covers. */
export function ShowTipsAgain({ game }: { game: CoachGame }) {
	const { t } = useI18n();
	const coach = t.common.coach;
	const [done, setDone] = useState(false);
	return (
		<View style={sheetStyles.again}>
			<Button
				variant="secondary"
				label={coach.showAgain}
				onPress={() => {
					resetCoachTips(game);
					setDone(true);
				}}
				testID="coach-show-again"
			/>
			<View accessibilityLiveRegion="polite">
				{done ? (
					<AppText variant="secondary">{coach.shownAgain}</AppText>
				) : null}
			</View>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		root: {
			gap: spacing.sm,
			borderRadius: radius.md,
			paddingHorizontal: spacing.lg,
			paddingVertical: spacing.md,
			backgroundColor: colors.accentDim,
		},
		actions: {
			flexDirection: "row",
			justifyContent: "flex-end",
			gap: spacing.sm,
		},
	});

const sheetStyles = StyleSheet.create({
	again: { gap: spacing.sm },
});
