/**
 * Add a friend: this player's own code to share, with its link as a QR code
 * for a friend's phone to scan, or a friend's code to send a request to,
 * typed or scanned from their QR code; a scanned link that names its sharer
 * opens the friend link screen instead (`app/friend.tsx`), which asks first.
 * The code is made on first open
 * (`friends.ensureFriendLink`).
 */
import { gameErrorMessage } from "@arcadeclub/core/errors";
import {
	editFriendCode,
	formatFriendCode,
	isFriendCode,
	namedFriendLinkOf,
	normalizeFriendCode,
} from "@arcadeclub/core/friends";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { api } from "../../../convex/api";
import { fmt, useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { Icon } from "../../../ui/icon";
import { Notice } from "../../../ui/notice";
import { QrCode } from "../../../ui/qr-code";
import { Sheet } from "../../../ui/sheet";
import { AppText } from "../../../ui/text";
import { TextField } from "../../../ui/text-field";
import { usePlayerIdentity } from "../../players/identity/use-player-identity";
import { useSessionAction } from "../../sessions/use-session-action";
import {
	type OwnFriendLink,
	shareFriendLink,
	webFriendUrl,
} from "../friend-links";
import { FriendScanner } from "./friend-scanner";

type Result = { tone: "info" | "error"; message: string };

export function AddFriendSheet({
	open,
	code,
	playerId,
	onClose,
}: {
	open: boolean;
	/** This player's code, or null before one was made. */
	code: string | null;
	/** This player's id, which their link carries; null before they have one. */
	playerId: string | null;
	onClose: () => void;
}) {
	const { t } = useI18n();
	const copy = t.profile.friends;
	const sheet = copy.sheet;
	const tokens = useTokens();
	const router = useRouter();
	const { displayName } = usePlayerIdentity();
	const ensureLink = useMutation(api.friends.ensureFriendLink);
	const sendRequest = useMutation(api.friends.sendRequest);
	const making = useSessionAction();
	const sending = useSessionAction();
	const [made, setMade] = useState<OwnFriendLink | null>(null);
	const [theirs, setTheirs] = useState("");
	const [result, setResult] = useState<Result | null>(null);
	const [scanning, setScanning] = useState(false);
	const own = code && playerId ? { code, playerId } : made;
	const ownUrl = own ? webFriendUrl(own) : null;
	// Asked once per opening, so a failure is shown rather than retried in a loop.
	const asked = useRef(false);
	const { run: runMaking } = making;

	useEffect(() => {
		if (!open || own || asked.current) return;
		asked.current = true;
		void runMaking(() => ensureLink({ displayName })).then((next) => {
			if (next) setMade(next);
		});
	}, [open, own, runMaking, ensureLink, displayName]);

	const close = () => {
		asked.current = false;
		making.reset();
		setTheirs("");
		setResult(null);
		setScanning(false);
		sending.reset();
		onClose();
	};

	// A link that names its sharer, scanned or pasted, opens its own screen,
	// which shows who it is and sends only once the player confirms.
	const openNamed = (link: { code: string; from: string }) => {
		close();
		router.push({ pathname: "/friend", params: link });
	};

	// One request at a time, whether typed or scanned: a second press before
	// the first answer would spend another try and overwrite its answer.
	const pending = useRef(false);

	/** Sends the typed code, or one read from a friend's QR code. */
	const send = async (entered = theirs) => {
		if (pending.current) return;
		setResult(null);
		if (!isFriendCode(entered)) {
			setResult({ tone: "error", message: sheet.invalid });
			return;
		}
		const typed = normalizeFriendCode(entered);
		pending.current = true;
		const answer = await sending
			.run(() => sendRequest({ code: typed, displayName }))
			.finally(() => {
				pending.current = false;
			});
		if (!answer) return;
		if (answer === "sent" || answer === "friends") setTheirs("");
		setResult(
			answer === "sent"
				? {
						tone: "info",
						message: fmt(sheet.sent, { code: formatFriendCode(typed) }),
					}
				: answer === "friends"
					? { tone: "info", message: sheet.nowFriends }
					: { tone: "error", message: sheet[answer] },
		);
	};

	const failure = sending.error ?? making.error;

	return (
		<Sheet
			open={open}
			title={sheet.title}
			closeLabel={sheet.close}
			onClose={close}
			closeTestID="add-friend-close"
		>
			<Card>
				<AppText variant="label">{sheet.yourCode.toUpperCase()}</AppText>
				<AppText variant="code" selectable testID="add-friend-own-code">
					{own ? formatFriendCode(own.code) : "…"}
				</AppText>
				{ownUrl ? (
					<View style={styles.qr} testID="add-friend-qr">
						<QrCode
							value={ownUrl}
							size={176}
							accessibilityLabel={sheet.qrAlt}
						/>
						<AppText variant="caption" style={styles.qrHint}>
							{sheet.qrHint}
						</AppText>
					</View>
				) : null}
				<Button
					variant="secondary"
					label={sheet.share}
					disabled={!own}
					icon={
						<Icon
							ios="square.and.arrow.up"
							android="share"
							size={18}
							color={tokens.accent}
						/>
					}
					onPress={() => {
						if (own) void shareFriendLink(t, own);
					}}
					testID="add-friend-share"
				/>
			</Card>
			<View style={styles.form}>
				{scanning ? (
					<FriendScanner
						onCode={(scanned, from) => {
							setScanning(false);
							if (from) {
								openNamed({ code: scanned, from });
								return;
							}
							// Kept in the field, so a failed request can be sent again.
							setTheirs(scanned);
							void send(scanned);
						}}
						onCancel={() => setScanning(false)}
					/>
				) : (
					<>
						<Button
							variant="secondary"
							label={sheet.scan}
							disabled={sending.busy}
							icon={
								<Icon
									ios="qrcode.viewfinder"
									android="qr_code_scanner"
									size={18}
									color={tokens.accent}
								/>
							}
							onPress={() => {
								setResult(null);
								setScanning(true);
							}}
							testID="add-friend-scan"
						/>
						<TextField
							label={sheet.theirCode}
							value={theirs}
							placeholder={sheet.codePlaceholder}
							onChangeText={(text) => {
								const named = namedFriendLinkOf(text);
								if (named) {
									openNamed(named);
									return;
								}
								setTheirs((current) => editFriendCode(current, text));
								setResult(null);
							}}
							autoCapitalize="characters"
							autoCorrect={false}
							returnKeyType="send"
							onSubmitEditing={() => void send()}
							testID="add-friend-code"
						/>
						<Button
							label={sending.busy ? sheet.sending : sheet.send}
							busy={sending.busy}
							onPress={() => void send()}
							testID="add-friend-send"
						/>
					</>
				)}
				<Notice
					tone={result?.tone ?? "error"}
					message={
						result?.message ??
						(failure ? gameErrorMessage(t, failure, copy.failed) : null)
					}
				/>
			</View>
		</Sheet>
	);
}

const styles = StyleSheet.create({
	form: { gap: spacing.md },
	qr: { alignItems: "center", gap: spacing.xs, paddingVertical: spacing.sm },
	qrHint: { textAlign: "center" },
});
