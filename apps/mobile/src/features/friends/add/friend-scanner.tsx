/**
 * The camera in the Add friend sheet: reads the QR code on a friend's Add
 * friend screen (their friend link) and hands its code on once. Any other QR
 * code, such as a room invite, says it is not a friend code. Camera access is
 * asked once per scan; refused, it says so and offers typing the code.
 */
import { friendCodeFromLink, friendLinkFromOf } from "@arcadeclub/core/friends";
import {
	type BarcodeScanningResult,
	CameraView,
	useCameraPermissions,
} from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { AppState, Linking, StyleSheet, View } from "react-native";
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
	/** The scanned code, with the sharer's player id when the link names one. */
	onCode: (code: string, from: string | null) => void;
	onCancel: () => void;
}) {
	const { t } = useI18n();
	const copy = t.profile.friends.scan;
	const styles = useThemedStyles(createStyles);
	const [permission, requestPermission, getPermission] = useCameraPermissions();
	const [rejected, setRejected] = useState<string | null>(null);
	// The camera keeps reporting the same code until it closes.
	const done = useRef(false);
	// Android can still say it may ask after a refusal: never ask twice.
	const asked = useRef(false);
	const [refused, setRefused] = useState(false);

	useEffect(() => {
		if (asked.current || !permission || permission.granted) return;
		asked.current = true;
		if (!permission.canAskAgain) {
			setRefused(true);
			return;
		}
		void requestPermission().then((answer) => {
			if (!answer.granted) setRefused(true);
		});
	}, [permission, requestPermission]);

	// Back from Settings with the camera allowed, the scanner opens.
	useEffect(() => {
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") void getPermission();
		});
		return () => subscription.remove();
	}, [getPermission]);

	function scanned({ data }: BarcodeScanningResult) {
		if (done.current) return;
		const code = friendCodeFromLink(data);
		if (code) {
			done.current = true;
			haptics.valueEntered();
			onCode(code, friendLinkFromOf(data));
			return;
		}
		if (data !== rejected) {
			setRejected(data);
			haptics.moveRejected();
		}
	}

	const denied = refused && !permission?.granted;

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
