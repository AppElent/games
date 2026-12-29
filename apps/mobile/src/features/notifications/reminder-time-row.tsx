/**
 * The daily reminder's time: iOS's compact time picker in the row, and on
 * Android a button that opens the system's time dialog.
 */
import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useI18n } from "../../i18n";
import {
	metrics,
	opacity,
	spacing,
	useAppearance,
	useTokens,
} from "../../theme";
import { AppText } from "../../ui/text";

function dateAt(hour: number, minute: number) {
	const date = new Date();
	date.setHours(hour, minute, 0, 0);
	return date;
}

export function ReminderTimeRow({
	hour,
	minute,
	onChange,
}: {
	hour: number;
	minute: number;
	onChange: (hour: number, minute: number) => void;
}) {
	const { t, locale } = useI18n();
	const tokens = useTokens();
	const { scheme } = useAppearance();
	const [dialog, setDialog] = useState(false);
	const label = t.profile.notifications.reminder.time;
	const value = dateAt(hour, minute);
	const pick = (date: Date) => onChange(date.getHours(), date.getMinutes());

	return (
		<View style={styles.row}>
			<AppText variant="body" style={styles.label}>
				{label}
			</AppText>
			{Platform.OS === "ios" ? (
				<DateTimePicker
					mode="time"
					display="compact"
					value={value}
					locale={locale}
					accentColor={tokens.accent}
					themeVariant={scheme}
					onValueChange={(_, date) => pick(date)}
					testID="notifications-sudokuReminder-time"
				/>
			) : (
				<>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={label}
						onPress={() => setDialog(true)}
						testID="notifications-sudokuReminder-time"
						style={({ pressed }) => [
							styles.android,
							pressed && { opacity: opacity.pressed },
						]}
					>
						<AppText variant="control" style={{ color: tokens.accent }}>
							{new Intl.DateTimeFormat(locale, {
								hour: "2-digit",
								minute: "2-digit",
							}).format(value)}
						</AppText>
					</Pressable>
					{dialog ? (
						<DateTimePicker
							mode="time"
							presentation="dialog"
							value={value}
							is24Hour={locale === "nl"}
							accentColor={tokens.accent}
							onValueChange={(_, date) => {
								setDialog(false);
								pick(date);
							}}
							onDismiss={() => setDialog(false)}
						/>
					) : null}
				</>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	row: {
		minHeight: metrics.hitTarget,
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
	},
	label: { flex: 1 },
	android: {
		minHeight: metrics.hitTarget,
		justifyContent: "center",
		paddingHorizontal: spacing.sm,
	},
});
