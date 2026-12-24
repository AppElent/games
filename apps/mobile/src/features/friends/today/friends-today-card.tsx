/**
 * On a solved daily: friends' times for it beside this player's own, fastest
 * first. Only for an account; the server answers once the player solved it.
 */
import { formatElapsed } from "@arcadeclub/core/elapsed";
import { friendsTodayBoard } from "@arcadeclub/core/friends";
import { StyleSheet } from "react-native";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { AppText } from "../../../ui/text";
import { usePlayerIdentity } from "../../players/identity/use-player-identity";
import { useBackendAuthReady } from "../../sessions/use-backend-auth-ready";
import { PeopleList } from "../components/people-list";
import { type Person, PersonRow } from "../components/person-row";

export function FriendsTodayCard({
	date,
	seconds,
}: {
	date: string;
	/** This player's time for the daily. */
	seconds: number;
}) {
	const { t } = useI18n();
	const copy = t.profile.friends.today;
	const { ready } = useBackendAuthReady();
	const identity = usePlayerIdentity();
	const friends = useQuery(api.friends.friendsToday, ready ? { date } : "skip");
	const own = useQuery(
		api.profile.get,
		ready ? { guestId: identity.guestId } : "skip",
	);
	if (!ready || friends === undefined) return null;
	const you: Person = {
		name: identity.displayName,
		avatar: own?.avatar ?? null,
		hue: own?.hue ?? null,
	};
	const rows = friendsTodayBoard(friends, seconds);
	return (
		<PeopleList title={copy.title}>
			{friends.length === 0 ? (
				<AppText variant="secondary" style={styles.none}>
					{copy.none}
				</AppText>
			) : (
				rows.map((row, index) => (
					<PersonRow
						// Friends' names are not unique; the board's order is.
						key={row.you ? "you" : `friend-${index}`}
						person={row.you ? { ...you, name: copy.you } : row}
						first={index === 0}
						testID={`friends-today-${index}`}
					>
						<AppText variant="control">{formatElapsed(row.seconds)}</AppText>
					</PersonRow>
				))
			)}
		</PeopleList>
	);
}

const styles = StyleSheet.create({
	none: { padding: spacing.lg },
});
