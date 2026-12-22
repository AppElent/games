import { gameErrorMessage } from "@arcadeclub/core/errors";
import { dailyPuzzle } from "@arcadeclub/core/sudoku-daily";
import { dailyCard } from "@arcadeclub/core/sudoku-daily-view";
import { sections } from "@arcadeclub/core/today";
import { useAuth } from "@clerk/expo";
import { useConvexConnectionState, useMutation } from "convex/react";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { haptics } from "../../../feedback/haptics";
import { fmt, useI18n } from "../../../i18n";
import { relativeTime } from "../../../i18n/relative-time";
import { dismissWelcome, rememberFinished } from "../../../storage/welcome";
import {
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { Button } from "../../../ui/button";
import { Notice } from "../../../ui/notice";
import { Screen } from "../../../ui/screen";
import { AppText } from "../../../ui/text";
import { useAppUpdate } from "../../../updates/use-app-update";
import { readGuestIdentity } from "../../players/identity/use-player-identity";
import { ReleaseSheet } from "../../profile/whats-new/release-sheet";
import { useBackendAuthReady } from "../../sessions/use-backend-auth-ready";
import { useSessionAction } from "../../sessions/use-session-action";
import {
	useDailyCopy,
	useSudokuDaily,
} from "../../sudoku/daily/use-sudoku-daily";
import { listSudokuSaves } from "../../sudoku/saves/sudoku-save-store";
import { APP_GAMES } from "../app-games";
import {
	accountSessionsOf,
	type ContinueItem,
	listContinueItems,
	removalOf,
} from "./continue-items";
import { GameCard } from "./game-card";
import { type OnlineStatus, useOnlineStatuses } from "./online-status";

const CONTINUE_LIMIT = 3;

export function PlayHomeScreen() {
	const router = useRouter();
	const { t, locale } = useI18n();
	const tokens = useTokens();
	const styles = useThemedStyles(createStyles);

	const { isSignedIn, userId } = useAuth();
	const { ready } = useBackendAuthReady();
	const owner = isSignedIn && userId ? userId : null;
	const participation = useQuery(
		api.sessions.listParticipation,
		ready ? {} : "skip",
	);
	const account = useMemo(
		() => (owner && participation ? accountSessionsOf(participation) : []),
		[owner, participation],
	);
	const [items, setItems] = useState<ContinueItem[]>([]);
	const { statuses, completed } = useOnlineStatuses(items);
	const [all, setAll] = useState(false);
	const [welcome, setWelcome] = useState(() => rememberFinished([]) !== true);
	const connection = useConvexConnectionState();
	const offline =
		!connection.isWebSocketConnected &&
		(connection.hasEverConnected || connection.connectionRetries > 0);
	const home = t.common.home;
	const daily = useSudokuDaily();
	const copy = useDailyCopy();
	const card =
		daily && dailyPuzzle(daily.today)
			? dailyCard(
					copy,
					daily.history,
					daily.today,
					daily.boardOf(daily.today)?.seconds ?? null,
				)
			: null;
	const playDaily = () => {
		if (!daily) return;
		if (card?.action === "result") router.push(`/sudoku/daily/${daily.today}`);
		else daily.play(daily.today);
	};
	const finished = completed.join(",");
	useEffect(() => {
		if (finished && rememberFinished(finished.split(",")) === true)
			setWelcome(false);
	}, [finished]);
	const update = useAppUpdate();
	const visible = items.filter((item) => statuses[item.id] !== null);

	const refresh = useCallback(() => {
		const saves = listSudokuSaves(owner);
		const solved = saves
			.filter((save) => save.status === "completed")
			.map((save) => save.id);
		const linked = new Set(saves.map((save) => save.cloud?.sessionId));
		for (const { session, participant } of participation ?? [])
			if (
				session.status === "completed" &&
				!participant.kickedAt &&
				participant.role !== "watcher" &&
				!linked.has(session._id)
			)
				solved.push(session._id);
		if (rememberFinished(solved) === true) setWelcome(false);
		setItems(listContinueItems(Date.now(), owner, account));
	}, [owner, account, participation]);
	useFocusEffect(refresh);

	const cancelGame = useMutation(api.sessions.cancel);
	const { run, error } = useSessionAction();
	const remove = (item: ContinueItem, status: OnlineStatus | undefined) => {
		const removal = removalOf(item, status);
		haptics.selectionChanged();
		const seat = item.seat;
		if (removal === "cancel" && seat) {
			Alert.alert(t.play.cancelLobbyTitle, t.play.cancelLobbyBody, [
				{ text: t.play.keepLobby, style: "cancel" },
				{
					text: t.play.cancelLobby,
					style: "destructive",
					onPress: () =>
						void run(async () => {
							await cancelGame({
								sessionId: seat.sessionId,
								hostParticipantId: seat.participantId,
								guestId: readGuestIdentity().id,
							});
							item.remove();
							refresh();
						}),
				},
			]);
			return;
		}
		const online = removal === "hide";
		Alert.alert(
			online ? t.play.removeOnlineTitle : t.play.removeSavedTitle,
			online ? t.play.removeOnlineBody : t.play.removeSavedBody,
			[
				{ text: t.common.actions.cancel, style: "cancel" },
				{
					text: t.play.remove,
					style: "destructive",
					onPress: () => {
						item.remove();
						refresh();
					},
				},
			],
		);
	};

	const detail = (item: ContinueItem, status: OnlineStatus | undefined) => {
		if (!item.seat) {
			const when = relativeTime(t, locale, item.updatedAt);
			// Two saves of one game, such as both backgammon modes, differ here.
			return item.label ? `${item.label(t)} · ${when}` : when;
		}
		if (!status) return t.play.onlineGame;
		// A lobby is identified by its code, a running game by who is in it.
		if (status.phase === "lobby") {
			return status.joinCode
				? `${t.play.inLobby} · ${fmt(t.play.code, { code: status.joinCode })}`
				: t.play.inLobby;
		}
		return status.others.length > 0
			? `${t.play.inProgress} · ${fmt(t.play.withPlayers, { names: status.others.join(", ") })}`
			: t.play.inProgress;
	};

	return (
		<Screen inTabs>
			<ReleaseSheet />
			{update.ready ? (
				<View style={styles.update} accessibilityLiveRegion="polite">
					<AppText variant="secondary" tone="default" style={styles.text}>
						{t.play.updateReady}
					</AppText>
					<Button
						label={t.play.restart}
						onPress={update.restart}
						variant="secondary"
						compact
						testID="play-update-restart"
					/>
				</View>
			) : null}
			{offline && (
				<AppText accessibilityLiveRegion="polite" variant="secondary">
					{home.offlineNotice}
				</AppText>
			)}
			{welcome ? (
				<View style={[styles.list, styles.welcome]}>
					<View style={styles.row}>
						<AppText
							variant="title"
							accessibilityRole="header"
							style={styles.text}
						>
							{home.welcome}
						</AppText>
						<Button
							compact
							variant="secondary"
							label={home.hide}
							onPress={() => {
								dismissWelcome();
								setWelcome(false);
							}}
							testID="welcome-hide"
						/>
					</View>
					<AppText variant="secondary">{home.start}</AppText>
					<GameCard
						start
						id="hitster"
						testID="start-hitster"
						title={home.friends}
						detail={t.catalog.hitster.title}
						onPress={() => router.push(APP_GAMES.hitster.href)}
					/>
					{card && (
						<GameCard
							start
							id="sudoku"
							testID="start-sudoku"
							title={home.quiet}
							detail={home.daily}
							onPress={playDaily}
						/>
					)}
					<GameCard
						start
						id="backgammon"
						testID="start-backgammon"
						title={home.two}
						detail={t.catalog.backgammon.title}
						onPress={() => router.push(APP_GAMES.backgammon.href)}
					/>
				</View>
			) : (
				visible.length > 0 && (
					<View style={styles.list}>
						<View style={styles.row}>
							<AppText
								variant="title"
								accessibilityRole="header"
								style={styles.text}
							>
								{home.resume}
							</AppText>
							{!all && visible.length > CONTINUE_LIMIT && (
								<Button
									compact
									variant="secondary"
									label={home.all}
									onPress={() => setAll(true)}
								/>
							)}
						</View>
						<Notice
							message={
								error
									? gameErrorMessage(
											t,
											error,
											t.common.errors.somethingWentWrong,
										)
									: null
							}
						/>
						{visible.slice(0, all ? undefined : CONTINUE_LIMIT).map((item) => {
							const status = statuses[item.id] ?? undefined;
							const game = APP_GAMES[item.gameType];
							return (
								<GameCard
									key={item.id}
									id={item.gameType}
									title={"titledBySession" in game ? status?.title : undefined}
									detail={detail(item, status)}
									chip={
										item.seat
											? offline
												? home.needsInternet
												: home.online
											: home.saved
									}
									onPress={() => router.push(item.href)}
									remove={() => remove(item, status)}
									testID={`continue-${item.id}`}
								/>
							);
						})}
					</View>
				)
			)}
			{(!daily || card) && (
				<View style={styles.list}>
					<AppText variant="title" accessibilityRole="header">
						{home.today}
					</AppText>
					{card ? (
						<GameCard
							id="sudoku"
							title={home.daily}
							detail={card.title}
							chip={card.streakLabel}
							button={card.button}
							onPress={playDaily}
							testID="today-sudoku"
						/>
					) : (
						<View
							style={{
								height: 112,
								backgroundColor: tokens.surface,
								borderRadius: radius.lg,
							}}
						/>
					)}
				</View>
			)}
			{(["party", "table", "solo"] as const).map((key) => (
				<View key={key} style={styles.list}>
					<AppText variant="title" accessibilityRole="header">
						{home[key]}
					</AppText>
					{sections[key].map((id) => (
						<GameCard
							key={id}
							id={id}
							offline={offline}
							onPress={() => router.push(APP_GAMES[id].href)}
							testID={`play-${id}`}
						/>
					))}
				</View>
			))}
		</Screen>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		update: {
			flexDirection: "row",
			flexWrap: "wrap",
			alignItems: "center",
			gap: spacing.md,
			borderRadius: radius.md,
			paddingHorizontal: spacing.lg,
			paddingVertical: spacing.md,
			backgroundColor: colors.accentDim,
		},
		list: { gap: spacing.md },
		row: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
		welcome: {
			padding: spacing.md,
			backgroundColor: colors.accentDim,
			borderRadius: radius.lg,
		},
		text: { flexShrink: 1, flexGrow: 1, gap: spacing.xxs },
	});
