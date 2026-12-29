/**
 * Profile → Notifications (APP-1238): one switch per push, saved on the
 * account so every phone it is signed in on follows it, and what the phone
 * allows. Turning a switch off stops that push from the next event.
 *
 * Below them the daily Sudoku reminder (APP-2225), kept on this phone: for
 * guests too, and on Android, where the push switches stay hidden until the
 * phone can receive pushes.
 */
import { PUSH_EVENTS, type PushEvent } from "@arcadeclub/core/push";
import { useAuth } from "@clerk/expo";
import { useMutation } from "convex/react";
import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { api } from "../../convex/api";
import { useQuery } from "../../convex/query-cache";
import { useI18n } from "../../i18n";
import { spacing } from "../../theme";
import { Button } from "../../ui/button";
import { Notice } from "../../ui/notice";
import { SwitchRow } from "../../ui/switch-row";
import { AppText } from "../../ui/text";
import { useBackendAuthReady } from "../sessions/use-backend-auth-ready";
import { usePush } from "./push-provider";
import { ReminderTimeRow } from "./reminder-time-row";
import { useSudokuReminder } from "./use-sudoku-reminder";

export function NotificationsSection() {
	const { t } = useI18n();
	const copy = t.profile.notifications;
	const { permission, notifications, ask } = usePush();
	const { isSignedIn } = useAuth();
	const { ready } = useBackendAuthReady();
	const pushes =
		Boolean(isSignedIn) && permission !== null && permission !== "unavailable";
	const settings = useQuery(api.push.settings, ready && pushes ? {} : "skip");
	const reminder = useSudokuReminder();
	const [failed, setFailed] = useState(false);
	const setSetting = useMutation(api.push.setSetting).withOptimisticUpdate(
		(store, { event, on }) => {
			const now = store.getQuery(api.push.settings, {});
			if (now) store.setQuery(api.push.settings, {}, { ...now, [event]: on });
		},
	);

	if (notifications === null || notifications === "unavailable") return null;

	const labels: Record<PushEvent, { label: string; hint?: string }> = {
		turn: { label: copy.turn, hint: copy.turnHint },
		roomJoin: { label: copy.roomJoin },
		invite: { label: copy.invite },
		friendRequest: { label: copy.friendRequest },
	};

	return (
		<View style={styles.section}>
			<AppText variant="label" accessibilityRole="header">
				{copy.title.toUpperCase()}
			</AppText>
			{pushes ? <AppText variant="secondary">{copy.body}</AppText> : null}
			{pushes && notifications === "undetermined" ? (
				<Button
					label={copy.allow}
					onPress={() => void ask("settings")}
					testID="notifications-allow"
				/>
			) : null}
			{notifications === "denied" ? (
				<>
					<Notice message={copy.denied} />
					<Button
						variant="secondary"
						label={copy.openSettings}
						onPress={() => void Linking.openSettings()}
						testID="notifications-open-settings"
					/>
				</>
			) : null}
			{(pushes ? PUSH_EVENTS : []).map((event) => (
				<SwitchRow
					key={event}
					label={labels[event].label}
					hint={labels[event].hint}
					value={settings?.[event] ?? true}
					disabled={!settings}
					onChange={(on) => {
						setFailed(false);
						setSetting({ event, on }).catch(() => setFailed(true));
					}}
					testID={`notifications-${event}`}
				/>
			))}
			<SwitchRow
				label={copy.reminder.label}
				hint={copy.reminder.hint}
				value={reminder.on}
				onChange={(on) => void reminder.setOn(on)}
				testID="notifications-sudokuReminder"
			/>
			{reminder.on ? (
				<ReminderTimeRow
					hour={reminder.reminder.hour}
					minute={reminder.reminder.minute}
					onChange={reminder.setTime}
				/>
			) : null}
			{reminder.blocked ? (
				<>
					<Notice message={copy.reminder.blocked} />
					<Button
						variant="secondary"
						label={copy.openSettings}
						onPress={() => void Linking.openSettings()}
						testID="notifications-sudokuReminder-settings"
					/>
				</>
			) : null}
			<Notice message={failed || reminder.failed ? copy.failed : null} />
		</View>
	);
}

const styles = StyleSheet.create({
	section: { gap: spacing.md },
});
