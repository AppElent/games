/** The shared table: felt, header, opponents, and the family's middle and hand. */
import {
	CARD_BOT_STRENGTH_GAMES,
	type CardGameDefinition,
} from "@arcadeclub/core/cards/engine";
import type { CardEvent } from "@arcadeclub/core/cards/events";
import {
	cardNewsSince,
	latestEventText,
} from "@arcadeclub/core/cards/table-view";
import { useAuth } from "@clerk/expo";
import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { haptics } from "../../../feedback/haptics";
import { useI18n } from "../../../i18n";
import { cardColors, metrics, spacing } from "../../../theme";
import { Icon } from "../../../ui/icon";
import { Toast } from "../../../ui/toast";
import { ReconnectingBanner } from "../../sessions/room/reconnecting-banner";
import { useBotStrengthLabel } from "../../table/bot-strength-label";
import { useTableAnnouncer } from "../../table/use-table-announcer";
import { Felt } from "../deck/felt";
import { RulesSheet } from "../deck/rules-sheet";
import { useCardWords } from "../deck/use-card-words";
import { FeltText, TABLE_TEXT_SCALE } from "./felt-ui";
import type { CardZones } from "./flights";
import type { CardTableBundle } from "./use-card-table";

/** The inline navigation bar on a phone in portrait. */
const NAV_BAR_HEIGHT = 44;

type HeaderIcon = Parameters<typeof Icon>[0]["ios"];
type HeaderAndroidIcon = Parameters<typeof Icon>[0]["android"];

export type HeaderAction = {
	label: string;
	ios: HeaderIcon;
	android: HeaderAndroidIcon;
	onPress: () => void;
	testID: string;
};

function HeaderActions({ actions }: { actions: readonly HeaderAction[] }) {
	return (
		<View style={styles.headerActions}>
			{actions.map((action) => (
				<Pressable
					key={action.testID}
					accessibilityRole="button"
					accessibilityLabel={action.label}
					onPress={action.onPress}
					testID={action.testID}
					style={styles.headerAction}
				>
					<Icon
						ios={action.ios}
						android={action.android}
						size={20}
						color={cardColors.ivory}
					/>
				</Pressable>
			))}
		</View>
	);
}

/** The latest thing that happened; `TableFrame` reads it out. */
export function EventTicker({
	events,
	table,
}: {
	events: readonly CardEvent[];
	table: CardTableBundle;
}) {
	const words = useCardWords();
	const text = latestEventText(events, words, table);
	return (
		<FeltText
			variant="caption"
			muted
			numberOfLines={2}
			style={styles.ticker}
			testID="cards-ticker"
		>
			{text}
		</FeltText>
	);
}

export function TableFrame({
	game,
	table,
	name,
	turn,
	events,
	mine,
	zones,
	seats,
	center,
	status,
	hand,
	flightLayer,
	headerActions,
	overlays,
	tip,
	error,
}: {
	game: CardGameDefinition;
	table: CardTableBundle;
	name: string;
	/** Whose turn it is as the turn line shows it, or null when no one has it. */
	turn: string | null;
	events: readonly CardEvent[];
	mine: boolean;
	zones: CardZones;
	seats: ReactNode;
	center: ReactNode;
	status: ReactNode;
	hand: ReactNode;
	flightLayer: ReactNode;
	headerActions?: readonly HeaderAction[];
	overlays?: ReactNode;
	/** A first-game tip, between the table and the hand so it never covers either. */
	tip?: ReactNode;
	error: string;
}) {
	const router = useRouter();
	const { isSignedIn } = useAuth();
	const { t } = useI18n();
	const cards = t.games.cards;
	const insets = useSafeAreaInsets();
	const [rulesOpen, setRulesOpen] = useState(false);
	const wasMine = useRef(mine);
	const words = useCardWords();
	const latestSeq = events.at(-1)?.seq ?? null;
	// Everything since the last news, so a move's side effects are all said.
	const heardSeq = useRef(latestSeq);
	useEffect(() => {
		heardSeq.current = latestSeq;
	}, [latestSeq]);
	// Kept here, not on the turn line, so the suit picker covering it cannot reset it.
	useTableAnnouncer(
		cardNewsSince(events, heardSeq.current, words, table),
		turn,
	);
	const strength = useBotStrengthLabel(
		(CARD_BOT_STRENGTH_GAMES as readonly string[]).includes(game.id),
		table,
	);

	// A nudge in the hand when it comes back round to you.
	useEffect(() => {
		if (mine && !wasMine.current) haptics.valueEntered();
		wasMine.current = mine;
	}, [mine]);

	const actions = useMemo(
		() => [
			...(headerActions ?? []),
			{
				label: cards.table.rules,
				ios: "book.closed" as const,
				android: "menu_book" as const,
				onPress: () => setRulesOpen(true),
				testID: "cards-rules",
			},
		],
		[headerActions, cards.table.rules],
	);
	const options = useMemo(
		() => ({
			title: name,
			headerTransparent: true,
			headerTintColor: cardColors.ivory,
			headerStyle: { backgroundColor: "transparent" },
			headerTitleStyle: { color: cardColors.ivory },
			headerRight: () => <HeaderActions actions={actions} />,
		}),
		[name, actions],
	);
	const code = table.session.joinCode;

	return (
		<View ref={zones.rootRef} collapsable={false} style={styles.root}>
			<Stack.Screen options={options} />
			<StatusBar style="light" />
			<Felt felt={game.felt} />
			<View
				style={[
					styles.grid,
					{
						paddingTop: insets.top + NAV_BAR_HEIGHT,
						paddingBottom: Math.max(insets.bottom - spacing.md, 0),
					},
				]}
			>
				{seats}
				<View style={styles.center}>{center}</View>
				<View style={styles.status}>
					{status}
					{strength ? (
						<FeltText variant="caption" muted testID="cards-strength">
							{strength}
						</FeltText>
					) : null}
				</View>
				{tip}
				{table.you === null ? (
					<View style={styles.spectator}>
						<FeltText variant="secondary">{cards.table.spectating}</FeltText>
						{code && isSignedIn ? (
							<Pressable
								accessibilityRole="link"
								hitSlop={12}
								onPress={() =>
									router.replace({ pathname: "/join", params: { code } })
								}
								testID="cards-rejoin"
							>
								<FeltText variant="secondary" style={styles.rejoin}>
									{cards.table.rejoin}
								</FeltText>
							</Pressable>
						) : null}
					</View>
				) : (
					hand
				)}
			</View>
			{flightLayer}
			{overlays}
			<ReconnectingBanner top={insets.top + NAV_BAR_HEIGHT + spacing.sm} />
			{error ? (
				<Animated.View
					entering={FadeIn.duration(150)}
					exiting={FadeOut.duration(150)}
					style={[
						styles.toast,
						{ top: insets.top + NAV_BAR_HEIGHT + spacing.sm },
					]}
				>
					<Toast message={error} maxFontSizeMultiplier={TABLE_TEXT_SCALE} />
				</Animated.View>
			) : null}
			<RulesSheet
				game={game}
				options={table.options}
				seats={table.seats.length}
				open={rulesOpen}
				onClose={() => setRulesOpen(false)}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	root: { flex: 1, backgroundColor: cardColors.panel },
	grid: { flex: 1 },
	center: {
		flex: 1,
		minHeight: 0,
		alignItems: "stretch",
		justifyContent: "center",
	},
	status: {
		alignItems: "center",
		gap: spacing.xxs,
		paddingHorizontal: metrics.screenGutter,
		paddingTop: spacing.xs,
	},
	ticker: { textAlign: "center", minHeight: 16 },
	headerActions: { flexDirection: "row" },
	headerAction: {
		minWidth: metrics.hitTarget,
		minHeight: metrics.hitTarget,
		alignItems: "center",
		justifyContent: "center",
	},
	spectator: {
		alignItems: "center",
		gap: spacing.xs,
		paddingVertical: spacing.xl,
	},
	rejoin: { color: cardColors.gold, fontWeight: "700" },
	toast: { position: "absolute", alignSelf: "center", maxWidth: "88%" },
});
