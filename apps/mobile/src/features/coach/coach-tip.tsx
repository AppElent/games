/**
 * A first-game tip, shown as the tables' info toast. It sits in the screen's
 * flow, under the board and dice, so it never covers them. Android reads it
 * through the live region; iOS has no live regions, so the tip is announced
 * as it appears.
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
import { spacing } from "../../theme";
import { Button } from "../../ui/button";
import { AppText } from "../../ui/text";
import { Toast } from "../../ui/toast";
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
	/** Where the tip sits, such as margins on a card table's felt. */
	style?: StyleProp<ViewStyle>;
}) {
	const { t } = useI18n();
	const coach = t.common.coach;

	useEffect(() => {
		if (text)
			AccessibilityInfo.announceForAccessibility(`${coach.label}: ${text}`);
	}, [text, coach.label]);

	return (
		<View accessibilityLiveRegion="polite" testID="coach-tip-region">
			{text ? (
				<Toast
					tone="info"
					style={style}
					testID="coach-tip"
					message={`${coach.label}: ${text}`}
					actions={[
						{ label: coach.skip, onPress: onSkip, testID: "coach-skip" },
						{
							label: coach.dismiss,
							onPress: onDismiss,
							primary: true,
							testID: "coach-dismiss",
						},
					]}
				/>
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

const sheetStyles = StyleSheet.create({
	again: { gap: spacing.sm },
});
