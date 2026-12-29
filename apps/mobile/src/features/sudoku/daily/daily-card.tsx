/**
 * Today's daily, at the top of the Sudoku screen. Opened with `?open=today`
 * (a tapped daily reminder, APP-2225), it opens today's board, or today's
 * result once solved: the day it is now, whenever the reminder came.
 */
import { dailyPuzzle } from "@arcadeclub/core/sudoku-daily";
import { dailyCard } from "@arcadeclub/core/sudoku-daily-view";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { plural } from "../../../i18n";
import {
	metrics,
	opacity,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { Icon } from "../../../ui/icon";
import { Notice } from "../../../ui/notice";
import { AppText } from "../../../ui/text";
import { DailyStrip, FlameIcon } from "./daily-parts";
import { dismissMovedNotice } from "./daily-store";
import {
	type SudokuDaily,
	useDailyCopy,
	useSudokuDaily,
} from "./use-sudoku-daily";

/** Nothing once the stock in this app has run out. */
export function DailyCard() {
	const router = useRouter();
	const tokens = useTokens();
	const styles = useThemedStyles(createStyles);
	const copy = useDailyCopy();
	const { daily } = copy.sudoku;
	const loaded = useSudokuDaily();
	const { open } = useLocalSearchParams<{ open?: string }>();
	const opened = useRef(false);

	useEffect(() => {
		if (open !== "today") {
			opened.current = false;
			return;
		}
		// Not on a stale copy: today may have been solved on the web since.
		if (!loaded?.live || opened.current) return;
		opened.current = true;
		router.setParams({ open: undefined });
		const { today, history, boardOf, play } = loaded;
		if (!dailyPuzzle(today)) return;
		const card = dailyCard(
			copy,
			history,
			today,
			boardOf(today)?.seconds ?? null,
		);
		if (card.action === "result") router.push(`/sudoku/daily/${today}`);
		else play(today);
	}, [open, loaded, router, copy]);

	if (loaded && !dailyPuzzle(loaded.today)) return null;
	return (
		<>
			{loaded ? <MovedNotice daily={loaded} /> : null}
			<Card style={styles.card}>
				<View style={styles.head}>
					<AppText variant="label" accessibilityRole="header">
						{daily.label}
					</AppText>
					<Pressable
						accessibilityRole="link"
						accessibilityLabel={daily.archiveTitle}
						onPress={() => router.push("/sudoku/daily")}
						testID="sudoku-daily-archive"
						style={({ pressed }) => [
							styles.archive,
							pressed && { opacity: opacity.pressed },
						]}
					>
						<AppText variant="control" style={{ color: tokens.accent }}>
							{daily.archiveTitle}
						</AppText>
						<Icon
							ios="chevron.right"
							android="chevron_right"
							size={14}
							color={tokens.accent}
						/>
					</Pressable>
				</View>
				{loaded ? (
					<Today daily={loaded} />
				) : (
					<AppText variant="secondary" style={styles.loading}>
						{daily.loading}
					</AppText>
				)}
			</Card>
		</>
	);
}

function Today({ daily }: { daily: SudokuDaily }) {
	const router = useRouter();
	const tokens = useTokens();
	const styles = useThemedStyles(createStyles);
	const { today, history, boardOf, play } = daily;
	const card = dailyCard(
		useDailyCopy(),
		history,
		today,
		boardOf(today)?.seconds ?? null,
	);
	const streaking = card.streak > 0;
	return (
		<>
			<AppText variant="title">{card.title}</AppText>
			<View style={styles.streak}>
				<View style={[styles.chip, streaking && styles.chipOn]}>
					<FlameIcon
						size={16}
						color={streaking ? tokens.orange : tokens.textMuted}
					/>
					<AppText
						variant="secondary"
						style={[styles.chipText, streaking && { color: tokens.orange }]}
					>
						{card.streakLabel}
					</AppText>
				</View>
				{card.bestLabel ? (
					<AppText variant="secondary">{card.bestLabel}</AppText>
				) : null}
			</View>
			<DailyStrip strip={card.strip} />
			<AppText variant="secondary">{card.line}</AppText>
			<Button
				label={card.button}
				onPress={() =>
					card.action === "result"
						? router.push(`/sudoku/daily/${today}`)
						: play(today)
				}
				testID="sudoku-daily-play"
			/>
		</>
	);
}

/** Says once that the days played as a guest are in the account now. */
function MovedNotice({ daily }: { daily: SudokuDaily }) {
	const { sudoku, locale } = useDailyCopy();
	const { accent } = useTokens();
	const { moved, history } = daily;
	// Leaving the screen is an answer too.
	useFocusEffect(
		useCallback(() => (moved ? dismissMovedNotice : undefined), [moved]),
	);
	if (!moved || history.current === 0) return null;
	return (
		<Notice
			tone="info"
			icon={
				<Icon
					ios="checkmark.circle"
					android="check_circle"
					size={20}
					color={accent}
				/>
			}
			title={sudoku.daily.mergedTitle}
			message={plural(locale, history.current, sudoku.daily.mergedPhone)}
			action={{ label: sudoku.daily.ok, onPress: dismissMovedNotice }}
		/>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		card: { gap: spacing.md },
		head: {
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "space-between",
			gap: spacing.sm,
			marginVertical: -spacing.sm,
		},
		archive: {
			minHeight: metrics.hitTarget,
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.xs,
		},
		// As tall as the card it becomes, so the picker below stays put.
		loading: { minHeight: 240 },
		streak: {
			flexDirection: "row",
			flexWrap: "wrap",
			alignItems: "center",
			gap: spacing.sm,
		},
		chip: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.xs,
			borderRadius: radius.pill,
			paddingHorizontal: spacing.md,
			paddingVertical: spacing.xs,
			backgroundColor: colors.surface2,
		},
		chipOn: { backgroundColor: colors.orangeDim },
		chipText: { fontWeight: "700" },
	});
