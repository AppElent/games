/**
 * A finished game from Profile's recent games: what it was, when, who won,
 * and everyone who played.
 */

import { seatPlayed } from "@arcadeclub/core/sessions";
import { Stack, useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { fmt, plural, useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Card } from "../../../ui/card";
import { CenteredState } from "../../../ui/centered-state";
import { Screen } from "../../../ui/screen";
import { AppText } from "../../../ui/text";
import { Avatar } from "../avatar/avatar";

export function ResultsScreen() {
	const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
	const { t, locale } = useI18n();
	const copy = t.common.results;
	const bundle = useQuery(api.sessions.getBundle, {
		sessionId: sessionId as Id<"gameSessions">,
	});
	const header = (
		<Stack.Screen options={{ title: copy.kicker, headerLargeTitle: false }} />
	);
	if (bundle === undefined) {
		return (
			<>
				{header}
				<CenteredState loading message={copy.loadingResults} />
			</>
		);
	}
	if (bundle === null) {
		return (
			<>
				{header}
				<CenteredState message={copy.sessionNotFound} />
			</>
		);
	}
	const { session, participants } = bundle;
	const players = participants.filter((participant) =>
		seatPlayed(session.gameType, participant),
	);
	const winners = players.filter((participant) =>
		session.winnerParticipantIds?.includes(participant._id),
	);
	const date = new Date(session.endedAt ?? session._creationTime);
	return (
		<Screen inTabs>
			{header}
			<View style={styles.head}>
				<AppText variant="title" accessibilityRole="header">
					{session.title}
				</AppText>
				<AppText variant="secondary">
					{t.catalog[session.gameType].title} ·{" "}
					{date.toLocaleDateString(locale, {
						day: "numeric",
						month: "long",
						year: "numeric",
					})}{" "}
					· {plural(locale, players.length, copy.participants)}
				</AppText>
				{winners.length > 0 ? (
					<AppText variant="heading" testID="results-winners">
						{fmt(copy.winnersAnnouncement, {
							names: winners.map((winner) => winner.displayName).join(", "),
						})}
					</AppText>
				) : null}
			</View>
			<Card>
				{players.map((player) => (
					<View key={player._id} style={styles.player}>
						<Avatar
							name={player.displayName}
							avatar={player.avatar}
							hue={player.hue}
							size={32}
						/>
						<AppText variant="body" style={styles.name} numberOfLines={1}>
							{player.displayName}
						</AppText>
					</View>
				))}
			</Card>
		</Screen>
	);
}

const styles = StyleSheet.create({
	head: { gap: spacing.xs },
	player: { flexDirection: "row", alignItems: "center", gap: spacing.md },
	name: { flex: 1 },
});
