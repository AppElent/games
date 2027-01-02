/**
 * The host's way out of a room nobody has started yet (APP-2243): close it
 * for everyone, or, signed out, sign in and keep it. Signing in hands the
 * room to the account (`profile.claimGuest`) and rebuilds the app on Play,
 * so the room is named as the place to come back to.
 */
import { gameErrorData, gameErrorMessage } from "@arcadeclub/core/errors";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { useSyncExternalStore } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { returnAfterSignIn } from "../../../auth/return-target";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { haptics } from "../../../feedback/haptics";
import { useI18n } from "../../../i18n";
import { reportError } from "../../../observability/report";
import { radius, spacing, type Tokens, useThemedStyles } from "../../../theme";
import { Button } from "../../../ui/button";
import { Notice } from "../../../ui/notice";
import { AppText } from "../../../ui/text";
import { type OnlineGameType, onlineSessionHref } from "../../play/app-games";
import { forgetSeat } from "../session-seats";
import { useBackendAuthReady } from "../use-backend-auth-ready";
import type { SeatArgs } from "../use-seated-session";

type Closing = { busy: boolean; error: unknown };
const IDLE: Closing = { busy: false, error: null };

/**
 * A room's close in flight, shared by every copy of these actions (the lobby
 * and its menu), so none of them offers a second try or a sign-in meanwhile.
 */
const closing = new Map<string, Closing>();
const listeners = new Set<() => void>();
function setClosing(sessionId: string, next: Closing) {
	if (next === IDLE) closing.delete(sessionId);
	else closing.set(sessionId, next);
	for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
		// Nobody shows the room's actions any more: a settled failure goes.
		if (listeners.size > 0) return;
		for (const [id, state] of closing) if (!state.busy) closing.delete(id);
	};
}
function useClosing(sessionId: string) {
	return useSyncExternalStore(subscribe, () => closing.get(sessionId) ?? IDLE);
}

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
	const { busy, error } = useClosing(seat.sessionId);
	// The phone can still hold a seat that is no longer the caller's, such as
	// an account's after signing out; offer nothing the server would refuse.
	const own = useQuery(api.sessions.ownSeat, {
		sessionId: seat.sessionId,
		participantId: seat.participantId,
		guestId: seat.guestId,
		supportsDoublingCube: true,
	});
	if (sessionStatus !== "lobby" || own !== seat.participantId) return null;

	async function close() {
		setClosing(seat.sessionId, { busy: true, error: null });
		try {
			await cancel({
				sessionId: seat.sessionId,
				hostParticipantId: seat.participantId,
				guestId: seat.guestId,
			});
		} catch (caught) {
			haptics.actionFailed();
			if (!gameErrorData(caught)) reportError(caught);
			setClosing(seat.sessionId, { busy: false, error: caught });
			return;
		}
		setClosing(seat.sessionId, IDLE);
		onLeave?.();
		forgetSeat(seat.sessionId);
		router.replace("/");
	}

	const confirmClose = () =>
		Alert.alert(copy.closeTitle, copy.closeBody, [
			{ text: copy.keep, style: "cancel" },
			{
				text: copy.closeConfirm,
				style: "destructive",
				onPress: () => void close(),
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
				<AppText variant="control" style={busy ? s.muted : s.danger}>
					{busy ? copy.closing : copy.close}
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
		muted: { color: colors.textMuted },
	});
