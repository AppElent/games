/**
 * The top of Profile: the avatar on the player hue (it and its label open
 * the picker), the name, then for an account four stats, the per-game
 * breakdown and the recent games; a guest is asked to sign in for those. Offline, what the app
 * already loaded stays, under a note.
 */

import { resolveAvatar } from "@arcadeclub/core/avatars";
import { formatElapsed } from "@arcadeclub/core/elapsed";
import {
	avatarLabel,
	namedRecentPlayers,
	recentGameName,
	recentPlayersLine,
	recentResult,
} from "@arcadeclub/core/profile-text";
import { SUDOKU_DIFFICULTIES } from "@arcadeclub/core/sudoku";
import { useAuth } from "@clerk/expo";
import { useConvexConnectionState } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { fmt, useI18n } from "../../../i18n";
import { radius, spacing, useTokens } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { AppText } from "../../../ui/text";
import { useBackendAuthReady } from "../../sessions/use-backend-auth-ready";
import { Avatar } from "../avatar/avatar";
import { AvatarPickerSheet } from "../avatar/avatar-picker-sheet";

type Overview = NonNullable<FunctionReturnType<typeof api.profile.overview>>;

export function ProfileOverview({
	name,
	guestId,
}: {
	/** The name other players see. */
	name: string;
	/** This phone's guest id, which keeps a guest's avatar. */
	guestId: string;
}) {
	const { t, locale } = useI18n();
	const me = t.profile.me;
	const tokens = useTokens();
	const { isSignedIn } = useAuth();
	const { ready } = useBackendAuthReady();
	// A guest reads its avatar by guest id; a signed-in player waits for Convex
	// to hold its token, or the query would answer as a guest.
	const choice = useQuery(
		api.profile.get,
		!isSignedIn || ready ? { guestId } : "skip",
	);
	const overview = useQuery(
		api.profile.overview,
		ready && isSignedIn ? {} : "skip",
	);
	const connection = useConvexConnectionState();
	const offline =
		!connection.isWebSocketConnected &&
		(connection.hasEverConnected || connection.connectionRetries > 0);
	const [picking, setPicking] = useState(false);

	const resolved = resolveAvatar(name, choice ?? {});
	const sinceLine = !isSignedIn
		? me.guestPhone
		: overview?.since == null
			? overview
				? me.playingSinceToday
				: ""
			: fmt(me.playingSince, {
					date: new Date(overview.since).toLocaleDateString(locale, {
						month: "long",
						year: "numeric",
					}),
				});
	const label = resolved.motif
		? avatarLabel(me, resolved.hue, resolved.motif)
		: me.chooseAvatar;

	return (
		<View style={styles.root}>
			{offline ? (
				<AppText variant="secondary" accessibilityLiveRegion="polite">
					{me.offline}
				</AppText>
			) : null}
			<View style={styles.header}>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={me.changeAvatar}
					disabled={choice === undefined}
					onPress={() => setPicking(true)}
					testID="profile-avatar"
				>
					<Avatar
						name={name}
						avatar={choice?.avatar}
						hue={choice?.hue}
						size={88}
					/>
				</Pressable>
				<AppText variant="title" accessibilityRole="header">
					{name}
				</AppText>
				{sinceLine ? <AppText variant="secondary">{sinceLine}</AppText> : null}
				<Pressable
					accessibilityRole="button"
					disabled={choice === undefined}
					onPress={() => setPicking(true)}
					hitSlop={8}
					testID="profile-avatar-label"
				>
					<AppText variant="control" style={{ color: tokens.accent }}>
						{label}
					</AppText>
				</Pressable>
			</View>
			{choice !== undefined ? (
				<AvatarPickerSheet
					open={picking}
					name={name}
					avatar={choice.avatar}
					hue={choice.hue}
					guestId={guestId}
					onClose={() => setPicking(false)}
				/>
			) : null}
			{isSignedIn ? (
				overview ? (
					<>
						<StatTiles stats={overview.stats} />
						<PerGame stats={overview.stats} />
						<RecentGames recent={overview.recent} />
					</>
				) : null
			) : (
				<GuestPrompt />
			)}
		</View>
	);
}

function StatTiles({ stats }: { stats: Overview["stats"] }) {
	const { t } = useI18n();
	const me = t.profile.me;
	const tiles = [
		{ id: "played", label: me.gamesPlayed, value: String(stats.gamesPlayed) },
		{ id: "wins", label: me.wins, value: String(stats.wins) },
		{ id: "streak", label: me.bestStreak, value: String(stats.bestStreak) },
		{
			id: "most",
			label: me.playedMost,
			value: stats.playedMost
				? t.catalog[stats.playedMost].title
				: me.nothingYet,
		},
	];
	return (
		<View style={styles.section}>
			<View style={styles.tiles}>
				{tiles.map((tile) => (
					<Card
						key={tile.id}
						style={styles.tile}
						testID={`profile-stat-${tile.id}`}
					>
						<AppText
							variant="title"
							numberOfLines={1}
							adjustsFontSizeToFit
							minimumFontScale={0.6}
						>
							{tile.value}
						</AppText>
						<AppText variant="secondary">{tile.label}</AppText>
					</Card>
				))}
			</View>
			{stats.gamesPlayed === 0 ? (
				<AppText variant="secondary">{me.empty}</AppText>
			) : null}
		</View>
	);
}

/** Played and won per game, most played first, then the best Sudoku times and Yatzy score. */
function PerGame({ stats }: { stats: Overview["stats"] }) {
	const { t } = useI18n();
	const me = t.profile.me;
	const tokens = useTokens();
	if (stats.games.length === 0) return null;
	const sudoku = SUDOKU_DIFFICULTIES.flatMap((difficulty) => {
		const seconds = stats.bestSudoku[difficulty];
		return seconds === undefined
			? []
			: [`${t.games.sudoku.difficulty[difficulty]} ${formatElapsed(seconds)}`];
	});
	const rows = [
		...stats.games.map((game) => ({
			id: game.gameType,
			label: t.catalog[game.gameType].title,
			value: fmt(me.playedWon, { played: game.played, won: game.won }),
		})),
		...(sudoku.length > 0
			? [{ id: "best-sudoku", label: me.bestSudoku, value: sudoku.join(" · ") }]
			: []),
		...(stats.bestYatzy !== null
			? [
					{
						id: "best-yatzy",
						label: me.bestYatzy,
						value: String(stats.bestYatzy),
					},
				]
			: []),
	];
	return (
		<View style={styles.section}>
			<AppText variant="label" accessibilityRole="header">
				{me.perGame.toUpperCase()}
			</AppText>
			<Card style={styles.list}>
				{rows.map((row, index) => (
					<View
						key={row.id}
						accessible
						testID={`profile-game-${row.id}`}
						style={[
							styles.row,
							index > 0 && {
								borderTopWidth: StyleSheet.hairlineWidth,
								borderTopColor: tokens.border,
							},
						]}
					>
						<AppText variant="body" numberOfLines={1} style={styles.rowText}>
							{row.label}
						</AppText>
						<AppText variant="secondary" style={styles.rowValue}>
							{row.value}
						</AppText>
					</View>
				))}
			</Card>
		</View>
	);
}

function RecentGames({ recent }: { recent: Overview["recent"] }) {
	const { t, locale } = useI18n();
	const me = t.profile.me;
	const tokens = useTokens();
	const router = useRouter();
	if (recent.length === 0) return null;
	return (
		<View style={styles.section}>
			<AppText variant="label" accessibilityRole="header">
				{me.recentGames.toUpperCase()}
			</AppText>
			<Card style={styles.list}>
				{recent.map((game, index) => {
					const result = recentResult(me, game.result, game.seconds);
					const name = recentGameName(t, game.gameType, game.variant);
					const players = namedRecentPlayers(t, game.players);
					const line = `${recentPlayersLine(me, locale, players, game.otherPlayers)} · ${new Date(
						game.endedAt,
					).toLocaleDateString(locale, { day: "numeric", month: "long" })}`;
					return (
						<Pressable
							key={game.sessionId}
							accessibilityRole="button"
							accessibilityLabel={`${name}, ${line}, ${result}`}
							onPress={() =>
								router.push({
									pathname: "/profile/results/[sessionId]",
									params: { sessionId: game.sessionId },
								})
							}
							testID={`profile-recent-${index}`}
							style={({ pressed }) => [
								styles.row,
								index > 0 && {
									borderTopWidth: StyleSheet.hairlineWidth,
									borderTopColor: tokens.border,
								},
								pressed && { backgroundColor: tokens.surfacePressed },
							]}
						>
							<View style={styles.rowText}>
								<AppText variant="body" numberOfLines={1}>
									{name}
								</AppText>
								<AppText variant="caption" numberOfLines={1}>
									{line}
								</AppText>
							</View>
							<AppText variant="control">{result}</AppText>
						</Pressable>
					);
				})}
			</Card>
		</View>
	);
}

function GuestPrompt() {
	const { t } = useI18n();
	const me = t.profile.me;
	const router = useRouter();
	return (
		<Card>
			<AppText variant="heading">{me.guestTitle}</AppText>
			<AppText variant="secondary">{me.guestBody}</AppText>
			<Button
				label={me.signIn}
				onPress={() => router.push("/sign-in")}
				testID="profile-sign-in"
			/>
			<Button
				variant="secondary"
				label={me.createAccount}
				onPress={() => router.push("/sign-up")}
				testID="profile-create-account"
			/>
		</Card>
	);
}

const styles = StyleSheet.create({
	root: { gap: spacing.xl },
	header: { alignItems: "center", gap: spacing.xs },
	section: { gap: spacing.md },
	tiles: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
	tile: { flexBasis: "47%", flexGrow: 1, gap: spacing.xxs },
	list: { padding: 0, gap: 0, overflow: "hidden", borderRadius: radius.lg },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
		paddingHorizontal: spacing.lg,
		paddingVertical: spacing.md,
		minHeight: 56,
	},
	rowText: { flex: 1, gap: spacing.xxs },
	rowValue: { flexShrink: 1, textAlign: "right" },
});
