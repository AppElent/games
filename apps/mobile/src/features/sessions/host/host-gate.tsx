/**
 * Shown in place of a "host" action when nobody is signed in: hosting needs
 * an account, joining does not. `full`: the game lets guests host, but too
 * many do right now (APP-1285).
 */
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Button } from "../../../ui/button";
import { AppText } from "../../../ui/text";

export function HostGate({ full = false }: { full?: boolean }) {
	const router = useRouter();
	const { t } = useI18n();
	const gate = t.common.hostGate;
	return (
		<View style={styles.gate}>
			<AppText variant="body">{full ? gate.fullHeading : gate.heading}</AppText>
			<AppText variant="secondary">{full ? gate.fullBody : gate.body}</AppText>
			<Button
				variant="secondary"
				label={t.common.actions.signIn}
				onPress={() => router.push("/sign-in")}
				testID="host-gate-sign-in"
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	gate: { gap: spacing.sm },
});
