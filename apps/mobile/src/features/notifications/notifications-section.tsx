/**
 * Profile → Notifications (APP-1238): one switch per push, saved on the
 * account so every phone it is signed in on follows it, and what iOS allows
 * on this phone. Turning a switch off stops that push from the next event.
 *
 * Hidden where this phone can't receive pushes yet (Android).
 */
import { PUSH_EVENTS, type PushEvent } from "@arcadeclub/core/push";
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

export function NotificationsSection() {
	const { t } = useI18n();
	const copy = t.profile.notifications;
	const { permission, ask } = usePush();
	const { ready } = useBackendAuthReady();
	const settings = useQuery(api.push.settings, ready ? {} : "skip");
	const [failed, setFailed] = useState(false);
	const setSetting = useMutation(api.push.setSetting).withOptimisticUpdate(
		(store, { event, on }) => {
			const now = store.getQuery(api.push.settings, {});
			if (now) store.setQuery(api.push.settings, {}, { ...now, [event]: on });
		},
	);

	if (permission === null || permission === "unavailable") return null;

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
			<AppText variant="secondary">{copy.body}</AppText>
			{permission === "undetermined" ? (
				<Button
					label={copy.allow}
					onPress={() => void ask("settings")}
					testID="notifications-allow"
				/>
			) : null}
			{permission === "denied" ? (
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
			{PUSH_EVENTS.map((event) => (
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
			<Notice message={failed ? copy.failed : null} />
		</View>
	);
}

const styles = StyleSheet.create({
	section: { gap: spacing.md },
});
