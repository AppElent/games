/**
 * What a guest refused by a guest limit (APP-2218) can do instead of trying
 * again: go back to the room they already host, and sign in to host more.
 */
import type { GuestLimitError } from "@arcadeclub/core/guest-hosting";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Button } from "../../../ui/button";
import { isOnlineAppGame, onlineSessionHref } from "../../play/app-games";
import { usePlayerIdentity } from "../../players/identity/use-player-identity";
import { rememberSeat } from "../session-seats";

export function GuestLimitActions({ code }: { code: GuestLimitError }) {
	const router = useRouter();
	const { t } = useI18n();
	const { guestId } = usePlayerIdentity();
	const room = useQuery(
		api.guestRooms.openRoom,
		code === "guestRoomOpen" ? { guestId } : "skip",
	);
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
				onPress={() => router.push("/sign-in")}
				testID="guest-limit-sign-in"
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	actions: { gap: spacing.sm },
});
