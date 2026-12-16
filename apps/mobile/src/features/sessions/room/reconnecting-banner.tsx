/**
 * "Reconnecting…" over the top of an online screen while the connection to the
 * game server is down. It floats, so the game does not jump when it comes and
 * goes, and lets every tap through.
 */
import { useConvexConnectionState } from "convex/react";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Toast } from "../../../ui/toast";

/** A blip shorter than this passes unseen. */
const GRACE_MS = 1_000;

function useReconnecting() {
	const down = !useConvexConnectionState().isWebSocketConnected;
	const [shown, setShown] = useState(false);
	useEffect(() => {
		if (!down) return;
		const timer = setTimeout(() => setShown(true), GRACE_MS);
		return () => {
			clearTimeout(timer);
			setShown(false);
		};
	}, [down]);
	return down && shown;
}

export function ReconnectingBanner({
	top = spacing.sm,
}: {
	/** Where it hangs, for a screen that runs under its header. */
	top?: number;
}) {
	const { t } = useI18n();
	if (!useReconnecting()) return null;
	return (
		<View pointerEvents="none" style={[styles.root, { top }]}>
			<View accessibilityLiveRegion="polite">
				<Toast
					tone="info"
					message={t.common.session.reconnecting}
					testID="reconnecting"
				/>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	root: { position: "absolute", alignSelf: "center", zIndex: 1 },
});
