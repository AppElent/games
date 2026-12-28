/**
 * What a guest refused a second room (APP-2218) can do instead of trying
 * again: go back to the room they already host, or sign in to host more.
 */
import { gameErrorData } from "@arcadeclub/core/errors";
import type { FunctionReturnType } from "convex/server";
import { type Href, usePathname, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { returnAfterSignIn } from "../../../auth/return-target";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Button } from "../../../ui/button";
import { isOnlineAppGame, onlineSessionHref } from "../../play/app-games";
import { usePlayerIdentity } from "../../players/identity/use-player-identity";
import { rememberSeat } from "../session-seats";

type OpenRoom = NonNullable<FunctionReturnType<typeof api.guestRooms.openRoom>>;

/**
 * Whether a host error is a `guestRoomOpen` refusal that still holds. The room
 * the guest hosts is watched live: once it closes the refusal is `stale`, so
 * the screen hides it and offers Create again. While the room is still
 * loading the guest counts as blocked.
 */
export function useGuestRoomLimit(error: unknown) {
	const { guestId } = usePlayerIdentity();
	const refused = gameErrorData(error)?.code === "guestRoomOpen";
	const room = useQuery(
		api.guestRooms.openRoom,
		refused ? { guestId } : "skip",
	);
	const stale = refused && room === null;
	return { blocked: refused && !stale, stale, room: room ?? null };
}

export function GuestLimitActions({ room }: { room: OpenRoom | null }) {
	const router = useRouter();
	const here = usePathname();
	const { t } = useI18n();
	const back =
		room && isOnlineAppGame(room.gameType)
			? { ...room, gameType: room.gameType }
			: null;
	return (
		<View style={styles.actions}>
			{back ? (
				<Button
					label={t.common.hostGate.backToRoom}
					onPress={() => {
						rememberSeat(back);
						router.replace(onlineSessionHref(back.gameType, back.sessionId));
					}}
					testID="guest-limit-back"
				/>
			) : null}
			<Button
				variant={back ? "secondary" : "primary"}
				label={t.common.actions.signIn}
				onPress={() => {
					// Signing in rebuilds the app on Play: come back to this setup.
					returnAfterSignIn(here as Href);
					router.push("/sign-in");
				}}
				testID="guest-limit-sign-in"
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	actions: { gap: spacing.sm },
});
