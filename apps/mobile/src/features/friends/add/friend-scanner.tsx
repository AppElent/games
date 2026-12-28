/**
 * The camera in the Add friend sheet: reads the QR code on a friend's Add
 * friend screen (their friend link) and hands its code on once. Any other QR
 * code, such as a room invite, says it is not a friend code. Without camera
 * access it says so, and the code field below stays the way in.
 */
import { friendCodeFromLink } from "@arcadeclub/core/friends";
import {
	type BarcodeScanningResult,
	CameraView,
	useCameraPermissions,
} from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { haptics } from "../../../feedback/haptics";
import { useI18n } from "../../../i18n";
import { radius, spacing, type Tokens, useThemedStyles } from "../../../theme";
import { Button } from "../../../ui/button";
import { Notice } from "../../../ui/notice";
import { AppText } from "../../../ui/text";

export function FriendScanner({
	onCode,
	onCancel,
}: {
	onCode: (code: string) => void;
	onCancel: () => void;
}) {
	const { t } = useI18n();
	const copy = t.profile.friends.scan;
	const styles = useThemedStyles(createStyles);
	const [permission, requestPermission] = useCameraPermissions();
	const [rejected, setRejected] = useState<string | null>(null);
	// The camera keeps reporting the same code until it closes.
	const done = useRef(false);

	useEffect(() => {
		if (permission && !permission.granted && permission.canAskAgain) {
			requestPermission();
		}
	}, [permission, requestPermission]);

	function scanned({ data }: BarcodeScanningResult) {
		if (done.current) return;
		const code = friendCodeFromLink(data);
		if (code) {
			done.current = true;
			haptics.valueEntered();
			onCode(code);
			return;
		}
		if (data !== rejected) {
			setRejected(data);
			haptics.moveRejected();
		}
	}

	const denied = permission && !permission.granted && !permission.canAskAgain;

	if (denied) {
		return (
			<View style={styles.root}>
				<Notice message={copy.cameraDenied} />
				<Button
					variant="secondary"
					label={t.common.joinPanel.openSettings}
					onPress={() => Linking.openSettings()}
					testID="friend-scan-settings"
				/>
				<Button
					variant="plain"
					label={copy.typeInstead}
					onPress={onCancel}
					testID="friend-scan-cancel"
				/>
			</View>
		);
	}

	return (
		<View style={styles.root}>
			<View style={styles.viewfinder}>
				{permission?.granted ? (
					<CameraView
						style={StyleSheet.absoluteFill}
						facing="back"
						barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
						onBarcodeScanned={scanned}
						testID="friend-scan-camera"
					/>
				) : null}
			</View>
			<AppText variant="secondary" style={styles.hint}>
				{copy.hint}
			</AppText>
			<Notice message={rejected ? copy.invalid : null} />
			<Button
				variant="plain"
				label={copy.typeInstead}
				onPress={onCancel}
				testID="friend-scan-cancel"
			/>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		root: { gap: spacing.md },
		viewfinder: {
			width: "100%",
			maxWidth: 360,
			aspectRatio: 1,
			alignSelf: "center",
			borderRadius: radius.lg,
			borderCurve: "continuous",
			overflow: "hidden",
			backgroundColor: colors.surface,
		},
		hint: { textAlign: "center" },
	});
