/** What a player sees instead of the room once the host has removed them. */
import { useRouter } from "expo-router";
import { useI18n } from "../../../i18n";
import { OnlineScreenFrame } from "../components/online-screen-frame";

export function RemovedScreen({ title }: { title: string }) {
	const { t } = useI18n();
	const router = useRouter();
	return (
		<OnlineScreenFrame
			title={title}
			blocked={t.common.session.removedTitle}
			blockedMessage={t.common.session.removedBody}
			blockedAction={{
				label: t.common.gameShell.returnToGames,
				onPress: () => router.replace("/"),
			}}
		/>
	);
}
