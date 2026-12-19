/** What a player sees instead of the room once it is closed to them. */

import type { RoomClosedReason } from "@arcadeclub/core/sessions";
import { useRouter } from "expo-router";
import { useI18n } from "../../../i18n";
import { OnlineScreenFrame } from "../components/online-screen-frame";

export function RoomClosedScreen({
	title,
	reason,
}: {
	title: string;
	reason: RoomClosedReason;
}) {
	const { t } = useI18n();
	const router = useRouter();
	const { session } = t.common;
	return (
		<OnlineScreenFrame
			title={title}
			blocked={
				reason === "removed" ? session.removedTitle : session.cancelledTitle
			}
			blockedMessage={
				reason === "removed" ? session.removedBody : session.cancelledBody
			}
			blockedAction={{
				label: t.common.gameShell.returnToGames,
				onPress: () => router.replace("/"),
			}}
		/>
	);
}
