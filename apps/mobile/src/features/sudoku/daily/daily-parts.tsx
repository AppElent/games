/** Looks the daily card and the completion share. */
import type { DailyStripDay } from "@arcadeclub/core/sudoku-daily-view";
import { StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import {
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { Icon } from "../../../ui/icon";
import { AppText } from "../../../ui/text";

const CIRCLE = 36;
/** Seven circles have to fit beside each other, so their text grows less. */
export const DATE_TEXT_SCALE = 1.4;

export function CheckIcon({ size }: { size: number }) {
	const { green } = useTokens();
	return <Icon ios="checkmark" android="check" size={size} color={green} />;
}

export function FlameIcon({ size, color }: { size: number; color: string }) {
	return (
		<Icon
			ios="flame.fill"
			android="local_fire_department"
			size={size}
			color={color}
		/>
	);
}

/** The last 7 days as dated circles: solved, open, and today ringed. */
export function DailyStrip({ strip }: { strip: DailyStripDay[] }) {
	const { t } = useI18n();
	const styles = useThemedStyles(createStyles);
	return (
		<View
			accessibilityRole="list"
			accessibilityLabel={t.games.sudoku.daily.last7}
			style={styles.strip}
		>
			{strip.map((day) => (
				<View
					key={day.date}
					accessible
					accessibilityLabel={day.label}
					style={styles.day}
				>
					<View
						style={[
							styles.circle,
							day.solved ? styles.solved : styles.open,
							day.today && styles.today,
						]}
					>
						{day.solved ? (
							<CheckIcon size={16} />
						) : (
							<AppText
								variant="secondary"
								tone={day.today ? "default" : "muted"}
								maxFontSizeMultiplier={DATE_TEXT_SCALE}
								style={styles.number}
							>
								{day.day}
							</AppText>
						)}
					</View>
					<AppText
						variant="caption"
						tone={day.today ? "default" : "muted"}
						style={day.today && styles.bold}
					>
						{day.letter}
					</AppText>
				</View>
			))}
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		strip: { flexDirection: "row" },
		day: { flex: 1, alignItems: "center", gap: spacing.xs },
		circle: {
			width: CIRCLE,
			height: CIRCLE,
			borderRadius: radius.pill,
			alignItems: "center",
			justifyContent: "center",
		},
		solved: { backgroundColor: colors.greenDim },
		open: { borderWidth: 1, borderColor: colors.border },
		today: { borderWidth: 2, borderColor: colors.accent },
		number: { fontWeight: "600", fontVariant: ["tabular-nums"] },
		bold: { fontWeight: "700" },
	});
