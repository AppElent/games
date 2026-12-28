/**
 * The top of Profile: the avatar on the player hue (it and its label open
 * the picker), the name, then for an account four stats, the per-game
 * breakdown and the recent games; a guest is asked to sign in for those. Until
 * Convex answers, and offline, the last answer this phone kept shows, under a
 * note when offline.
 */

import { resolveAvatar } from "@arcadeclub/core/avatars";
import { formatElapsed } from "@arcadeclub/core/elapsed";
import {
	avatarLabel,
	gameRecord,
	namedRecentPlayers,
	recentGameName,
	recentPlayersLine,
	recentResult,
} from "@arcadeclub/core/profile-text";
import { SUDOKU_DIFFICULTIES } from "@arcadeclub/core/sudoku";
import { useAuth } from "@clerk/expo";
import { useConvexConnectionState } from "convex/react";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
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
import {
	answerFor,
	keepable,
	type ProfileOverviewData,
	profileScope,
	readCachedProfile,
	writeCachedProfile,
} from "./profile-cache";

type Overview = ProfileOverviewData;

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
	const { isSignedIn, userId } = useAuth();
	const { ready } = useBackendAuthReady();
	const account = isSignedIn ? (userId ?? null) : null;
	// A guest reads its avatar by guest id; a signed-in player waits for Convex
	// to hold its token, or the query would answer as a guest. An answer for
	// another identity (Convex lagging a sign-out or switch) counts as none.
	const choice = answerFor(
		useQuery(api.profile.get, !isSignedIn || ready ? { guestId } : "skip"),
		account,
	);
	const overview = answerFor(
		useQuery(api.profile.overview, ready && isSignedIn ? {} : "skip"),
		account,
	);
	const scope = profileScope(account, guestId);
	const [kept, setKept] = useState(() => ({
		scope,
		profile: readCachedProfile(scope),
	}));
	const fallback =
		kept.scope === scope ? kept.profile : readCachedProfile(scope);
	useEffect(() => {
		const keptChoice = keepable(choice);
		const keptOverview = keepable(overview);
		if (keptChoice === undefined && keptOverview === undefined) return;
		const before = readCachedProfile(scope);
		const profile = {
			choice: keptChoice ?? before?.choice ?? null,
			overview: account ? (keptOverview ?? before?.overview ?? null) : null,
		};
		writeCachedProfile(scope, profile);
		setKept({ scope, profile });
	}, [scope, account, choice, overview]);
	// The live answer wins; the kept one fills in until it comes.
	const shownChoice = choice ?? fallback?.choice ?? undefined;
	const shownOverview = account
		? (overview ?? fallback?.overview ?? null)
		: null;
	const connection = useConvexConnectionState();
	const offline =
		!connection.isWebSocketConnected &&
		(connection.hasEverConnected || connection.connectionRetries > 0);
	const [picking, setPicking] = useState(false);

	const resolved = resolveAvatar(name, shownChoice ?? {});
	const sinceLine = !isSignedIn
		? me.guestPhone
		: shownOverview?.since == null
			? shownOverview
				? me.playingSinceToday
				: ""
			: fmt(me.playingSince, {
					date: new Date(shownOverview.since).toLocaleDateString(locale, {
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
						avatar={shownChoice?.avatar}
						hue={shownChoice?.hue}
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
				shownOverview ? (
					<>
						<StatTiles stats={shownOverview.stats} />
						<PerGame stats={shownOverview.stats} />
						<RecentGames recent={shownOverview.recent} />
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
			value: gameRecord(me, game),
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
							styles.statRow,
							index > 0 && {
								borderTopWidth: StyleSheet.hairlineWidth,
								borderTopColor: tokens.border,
							},
						]}
					>
						<AppText variant="body">{row.label}</AppText>
						<AppText variant="secondary">{row.value}</AppText>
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
					const result = recentResult(
						me,
						game.result,
						game.seconds,
						game.placement,
					);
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
	statRow: {
		flexDirection: "column",
		alignItems: "flex-start",
		gap: spacing.xxs,
	},
});
