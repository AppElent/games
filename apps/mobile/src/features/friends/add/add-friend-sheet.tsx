/**
 * Add a friend: this player's own code to share, or a friend's code to send
 * a request to. The code is made on first open (`friends.ensureCode`).
 */
import { gameErrorMessage } from "@arcadeclub/core/errors";
import {
	FRIEND_CODE_LENGTH,
	formatFriendCode,
	isFriendCode,
	normalizeFriendCode,
} from "@arcadeclub/core/friends";
import { useMutation } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { api } from "../../../convex/api";
import { fmt, useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { Icon } from "../../../ui/icon";
import { Notice } from "../../../ui/notice";
import { Sheet } from "../../../ui/sheet";
import { AppText } from "../../../ui/text";
import { TextField } from "../../../ui/text-field";
import { usePlayerIdentity } from "../../players/identity/use-player-identity";
import { useSessionAction } from "../../sessions/use-session-action";
import { shareFriendLink } from "../friend-links";

type Result = { tone: "info" | "error"; message: string };

export function AddFriendSheet({
	open,
	code,
	onClose,
}: {
	open: boolean;
	/** This player's code, or null before one was made. */
	code: string | null;
	onClose: () => void;
}) {
	const { t } = useI18n();
	const copy = t.profile.friends;
	const sheet = copy.sheet;
	const tokens = useTokens();
	const { displayName } = usePlayerIdentity();
	const ensureCode = useMutation(api.friends.ensureCode);
	const sendRequest = useMutation(api.friends.sendRequest);
	const making = useSessionAction();
	const sending = useSessionAction();
	const [made, setMade] = useState<string | null>(null);
	const [theirs, setTheirs] = useState("");
	const [result, setResult] = useState<Result | null>(null);
	const own = code ?? made;
	// Asked once per opening, so a failure is shown rather than retried in a loop.
	const asked = useRef(false);
	const { run: runMaking } = making;

	useEffect(() => {
		if (!open || own || asked.current) return;
		asked.current = true;
		void runMaking(() => ensureCode({ displayName })).then((next) => {
			if (next) setMade(next);
		});
	}, [open, own, runMaking, ensureCode, displayName]);

	const close = () => {
		asked.current = false;
		making.reset();
		setTheirs("");
		setResult(null);
		sending.reset();
		onClose();
	};

	const send = async () => {
		setResult(null);
		if (!isFriendCode(theirs)) {
			setResult({ tone: "error", message: sheet.invalid });
			return;
		}
		const typed = normalizeFriendCode(theirs);
		const answer = await sending.run(() =>
			sendRequest({ code: typed, displayName }),
		);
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
					{own ? formatFriendCode(own) : "…"}
				</AppText>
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
				<TextField
					label={sheet.theirCode}
					value={theirs}
					placeholder={sheet.codePlaceholder}
					onChangeText={(text) => {
						setTheirs(normalizeFriendCode(text));
						setResult(null);
					}}
					autoCapitalize="characters"
					autoCorrect={false}
					maxLength={FRIEND_CODE_LENGTH}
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
});
