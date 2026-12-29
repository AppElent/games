/**
 * The daily reminder's time: iOS's compact time picker in the row, and on
 * Android a button that opens the system's time dialog.
 */
import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { getCalendars } from "expo-localization";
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

/**
 * The time on a day no time zone changes its clocks, so a time that does not
 * exist today (02:30 on a spring-forward day) still shows as itself.
 */
function dateAt(hour: number, minute: number) {
	return new Date(2000, 0, 15, hour, minute);
}

/** The phone's own 12- or 24-hour clock; the language's when it says nothing. */
function uses24HourClock() {
	return getCalendars()[0]?.uses24hourClock ?? undefined;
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
	const clock24 = uses24HourClock();
	const shown = new Intl.DateTimeFormat(locale, {
		hour: "2-digit",
		minute: "2-digit",
		...(clock24 === undefined ? {} : { hourCycle: clock24 ? "h23" : "h12" }),
	}).format(value);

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
						accessibilityValue={{ text: shown }}
						onPress={() => setDialog(true)}
						testID="notifications-sudokuReminder-time"
						style={({ pressed }) => [
							styles.android,
							pressed && { opacity: opacity.pressed },
						]}
					>
						<AppText variant="control" style={{ color: tokens.accent }}>
							{shown}
						</AppText>
					</Pressable>
					{dialog ? (
						<DateTimePicker
							mode="time"
							presentation="dialog"
							value={value}
							is24Hour={clock24 ?? locale === "nl"}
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
