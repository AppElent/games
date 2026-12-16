/** Names the players whose phones went quiet; nothing while everyone is here. */
import { awayPlayers } from "@arcadeclub/core/presence";
import { fmt, useI18n } from "../../../i18n";
import { AppText } from "../../../ui/text";
import { usePresenceNow } from "./use-presence-now";

type Player = {
	_id: string;
	displayName: string;
	role: string;
	lastSeen: number;
	kickedAt?: number;
};

/** The ids of the players this viewer sees as away. */
export function useAwayIds(
	players: readonly Player[],
	viewerId: string | null | undefined,
): ReadonlySet<string> {
	const now = usePresenceNow();
	return new Set(awayPlayers(players, viewerId, now).map((row) => row._id));
}

export function AwayLine({
	players,
	viewerId,
}: {
	players: readonly Player[];
	viewerId: string | null | undefined;
}) {
	const { t } = useI18n();
	const now = usePresenceNow();
	const away = awayPlayers(players, viewerId, now);
	if (away.length === 0) return null;
	return (
		<AppText
			variant="caption"
			accessibilityLiveRegion="polite"
			testID="room-away"
		>
			{fmt(t.common.session.awayPlayers, {
				names: away.map((player) => player.displayName).join(", "),
			})}
		</AppText>
	);
}
