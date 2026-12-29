/**
 * The host's way out of a room nobody has started yet (APP-2243): close it
 * for everyone, or, signed out, sign in and keep it. Signing in hands the
 * room to the account (`profile.claimGuest`) and rebuilds the app on Play,
 * so the room is named as the place to come back to.
 */
import { gameErrorMessage } from "@arcadeclub/core/errors";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { returnAfterSignIn } from "../../../auth/return-target";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { useI18n } from "../../../i18n";
import { radius, spacing, type Tokens, useThemedStyles } from "../../../theme";
import { Button } from "../../../ui/button";
import { Notice } from "../../../ui/notice";
import { AppText } from "../../../ui/text";
import { type OnlineGameType, onlineSessionHref } from "../../play/app-games";
import { forgetSeat } from "../session-seats";
import { useBackendAuthReady } from "../use-backend-auth-ready";
import type { SeatArgs } from "../use-seated-session";
import { useSessionAction } from "../use-session-action";

export function LobbyExitActions({
	game,
	sessionStatus,
	seat,
	onLeave,
}: {
	game: OnlineGameType;
	/**
	 * Only a session still in its lobby can be closed: a reopened room's game
	 * may show its lobby again while the session itself stays active.
	 */
	sessionStatus: string;
	/** The host's own seat. */
	seat: SeatArgs;
	/** Before the app leaves the room, such as closing the sheet it sits in. */
	onLeave?: () => void;
}) {
	const { t } = useI18n();
	const copy = t.common.lobbyExit;
	const s = useThemedStyles(createStyles);
	const router = useRouter();
	const auth = useBackendAuthReady();
	const cancel = useMutation(api.sessions.cancel);
	const { run, busy, error } = useSessionAction();
	// The phone can still hold a seat that is no longer the caller's, such as
	// an account's after signing out; offer nothing the server would refuse.
	const own = useQuery(api.sessions.ownSeat, {
		sessionId: seat.sessionId,
		participantId: seat.participantId,
		guestId: seat.guestId,
	});
	if (sessionStatus !== "lobby" || own !== seat.participantId) return null;

	const confirmClose = () =>
		Alert.alert(copy.closeTitle, copy.closeBody, [
			{ text: copy.keep, style: "cancel" },
			{
				text: copy.closeConfirm,
				style: "destructive",
				onPress: () =>
					void run(async () => {
						await cancel({
							sessionId: seat.sessionId,
							hostParticipantId: seat.participantId,
							guestId: seat.guestId,
						});
						onLeave?.();
						forgetSeat(seat.sessionId);
						router.replace("/");
					}),
			},
		]);

	return (
		<View style={s.root}>
			{auth.isSignedIn ? null : (
				<>
					<Button
						variant="secondary"
						label={copy.signIn}
						disabled={busy}
						onPress={() => {
							returnAfterSignIn(onlineSessionHref(game, seat.sessionId));
							onLeave?.();
							router.push("/sign-in");
						}}
						testID="lobby-sign-in"
					/>
					<AppText variant="caption" style={s.center}>
						{copy.signInHint}
					</AppText>
				</>
			)}
			<Pressable
				accessibilityRole="button"
				accessibilityHint={copy.closeHint}
				accessibilityState={{ disabled: busy }}
				disabled={busy}
				onPress={confirmClose}
				style={({ pressed }) => [s.close, pressed && s.pressed]}
				testID="lobby-close"
			>
				<AppText variant="control" style={s.danger}>
					{copy.close}
				</AppText>
			</Pressable>
			<Notice
				message={
					error
						? gameErrorMessage(t, error, t.common.errors.somethingWentWrong)
						: null
				}
			/>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		root: { gap: spacing.sm },
		center: { textAlign: "center" },
		close: {
			minHeight: 44,
			alignItems: "center",
			justifyContent: "center",
			borderRadius: radius.md,
		},
		pressed: { backgroundColor: colors.surfacePressed },
		danger: { color: colors.danger },
	});
