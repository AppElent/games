/**
 * A finished game from Profile's recent games: what it was, when, who won,
 * and everyone who played, the computer at a card or dice table too.
 */

import {
	namedRecentPlayers,
	resultGroups,
} from "@arcadeclub/core/profile-text";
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
	const details = useQuery(api.profile.resultDetails, {
		sessionId: sessionId as Id<"gameSessions">,
	});
	const header = (
		<Stack.Screen options={{ title: copy.kicker, headerLargeTitle: false }} />
	);
	if (bundle === undefined || details === undefined) {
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
	if (details === null) {
		return (
			<>
				{header}
				<CenteredState message={copy.playingAgain} />
			</>
		);
	}
	const { session } = bundle;
	const players = namedRecentPlayers(t, details.players);
	const winners = players.filter((player) => player.won);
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
				{!details.clockTeams && winners.length > 0 ? (
					<AppText variant="heading" testID="results-winners">
						{fmt(copy.winnersAnnouncement, {
							names: winners.map((winner) => winner.name).join(", "),
						})}
					</AppText>
				) : null}
			</View>
			{resultGroups(
				players,
				details.clockTeams,
				t.games.beatTheClock.teams,
				copy.unknownTeam,
			).map((group) => (
				<Card key={group.title}>
					{group.title && (
						<AppText variant="heading" accessibilityRole="header">
							{group.title}
						</AppText>
					)}
					{group.players.map((player, index) => (
						<View
							key={player.participantId ?? `bot-${index}`}
							style={styles.player}
						>
							<Avatar
								name={player.name}
								avatar={player.avatar}
								hue={player.hue}
								size={32}
							/>
							<AppText variant="body" style={styles.name} numberOfLines={1}>
								{player.name}
							</AppText>
							{player.won ? (
								<AppText variant="secondary" testID="results-won">
									{t.profile.me.result.won}
								</AppText>
							) : null}
						</View>
					))}
				</Card>
			))}
		</Screen>
	);
}

const styles = StyleSheet.create({
	head: { gap: spacing.xs },
	player: { flexDirection: "row", alignItems: "center", gap: spacing.md },
	name: { flex: 1 },
});
