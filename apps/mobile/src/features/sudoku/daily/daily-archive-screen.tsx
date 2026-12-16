/** The last 30 dailies on a calendar, with the chosen day's card below. */
import {
	type DailyCell,
	dailyCalendar,
	dailyDayCard,
} from "@arcadeclub/core/sudoku-daily-view";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { haptics } from "../../../feedback/haptics";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { CenteredState } from "../../../ui/centered-state";
import { Icon } from "../../../ui/icon";
import { Screen } from "../../../ui/screen";
import { AppText } from "../../../ui/text";
import { CheckIcon, DATE_TEXT_SCALE } from "./daily-parts";
import {
	type SudokuDaily,
	useDailyCopy,
	useSudokuDaily,
} from "./use-sudoku-daily";

const WEEK = 7;
// Empty slots must take the same space as buttons in a partial week.
const columnStyle = { flex: 1, minWidth: metrics.hitTarget };

export function DailyArchiveScreen() {
	const { daily } = useDailyCopy().sudoku;
	const loaded = useSudokuDaily();
	return (
		<>
			<Stack.Screen options={{ title: daily.archiveTitle }} />
			{loaded ? (
				<Screen>
					<AppText variant="secondary">{daily.archiveIntro}</AppText>
					<Archive daily={loaded} />
				</Screen>
			) : (
				<CenteredState loading title={daily.loading} />
			)}
		</>
	);
}

/** Rows of seven, starting on the first day's weekday. */
function weeksOf(cells: DailyCell[], offset: number) {
	const slots: (DailyCell | null)[] = [
		...new Array<null>(offset).fill(null),
		...cells,
	];
	while (slots.length % WEEK !== 0) slots.push(null);
	return Array.from({ length: slots.length / WEEK }, (_, week) =>
		slots.slice(week * WEEK, (week + 1) * WEEK),
	);
}

function Archive({ daily }: { daily: SudokuDaily }) {
	const copy = useDailyCopy();
	const styles = useThemedStyles(createStyles);
	const compact = useWindowDimensions().width < 360;
	const weekStyle = compact ? styles.compactWeek : styles.week;
	const { daily: words } = copy.sudoku;
	const { history, today, boardOf } = daily;
	const calendar = dailyCalendar(
		copy,
		history,
		today,
		(date) => boardOf(date) !== null,
	);
	const [picked, setPicked] = useState<string | null>(null);
	// A picked day can drop off the list when midnight passes.
	const selected =
		calendar.cells.find((cell) => cell.date === picked)?.date ?? today;
	return (
		<>
			<Card style={[styles.calendar, compact && styles.compactCalendar]}>
				<AppText variant="control" accessibilityRole="header">
					{calendar.range}
				</AppText>
				<View
					style={weekStyle}
					accessibilityElementsHidden
					importantForAccessibility="no-hide-descendants"
				>
					{words.weekdayLetters.map((letter, column) => (
						<AppText
							// biome-ignore lint/suspicious/noArrayIndexKey: two weekdays share a letter; the columns never move.
							key={column}
							variant="caption"
							style={styles.letter}
						>
							{letter}
						</AppText>
					))}
				</View>
				<View style={styles.weeks}>
					{weeksOf(calendar.cells, calendar.offset).map((week, row) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: a week is its row.
						<View key={row} style={weekStyle}>
							{week.map((cell, column) =>
								cell ? (
									<Day
										key={cell.date}
										cell={cell}
										selected={cell.date === selected}
										onPress={() => {
											haptics.selectionChanged();
											setPicked(cell.date);
										}}
									/>
								) : (
									// biome-ignore lint/suspicious/noArrayIndexKey: an empty slot is its column.
									<View key={column} style={columnStyle} />
								),
							)}
						</View>
					))}
				</View>
				<Legend />
			</Card>
			<SelectedDay daily={daily} date={selected} />
		</>
	);
}

function ProgressIcon({ size }: { size: number }) {
	const { accent } = useTokens();
	return (
		<Icon
			ios="circle.lefthalf.filled"
			android="contrast"
			size={size}
			color={accent}
		/>
	);
}

function Day({
	cell,
	selected,
	onPress,
}: {
	cell: DailyCell;
	selected: boolean;
	onPress: () => void;
}) {
	const styles = useThemedStyles(createStyles);
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={cell.label}
			accessibilityState={{ selected }}
			onPress={onPress}
			testID={`sudoku-daily-${cell.date}`}
			style={[
				styles.day,
				styles[cell.status],
				cell.today && styles.today,
				selected && styles.selected,
			]}
		>
			<AppText
				variant="secondary"
				tone="default"
				maxFontSizeMultiplier={DATE_TEXT_SCALE}
				style={[styles.number, styles[`${cell.status}Text`]]}
			>
				{cell.day}
			</AppText>
			{cell.status === "solved" ? <CheckIcon size={12} /> : null}
			{cell.status === "progress" ? <ProgressIcon size={12} /> : null}
		</Pressable>
	);
}

function Legend() {
	const { daily } = useDailyCopy().sudoku;
	const styles = useThemedStyles(createStyles);
	const entries = [
		{
			label: daily.legendSolved,
			mark: (
				<View style={[styles.mark, styles.solved]}>
					<CheckIcon size={10} />
				</View>
			),
		},
		{ label: daily.legendProgress, mark: <ProgressIcon size={14} /> },
		{
			label: daily.legendToday,
			mark: <View style={[styles.mark, styles.today]} />,
		},
	];
	return (
		<View style={styles.legend}>
			{entries.map(({ label, mark }) => (
				<View key={label} style={styles.entry}>
					{mark}
					<AppText variant="caption">{label}</AppText>
				</View>
			))}
		</View>
	);
}

function SelectedDay({ daily, date }: { daily: SudokuDaily; date: string }) {
	const router = useRouter();
	const styles = useThemedStyles(createStyles);
	const card = dailyDayCard(
		useDailyCopy(),
		daily.history,
		daily.today,
		date,
		daily.boardOf(date)?.seconds ?? null,
	);
	return (
		<Card style={styles.card}>
			<View accessibilityLiveRegion="polite" style={styles.dayText}>
				<AppText variant="heading">{card.title}</AppText>
				<AppText variant="secondary">{card.line}</AppText>
			</View>
			<Button
				label={card.button}
				onPress={() =>
					card.action === "result"
						? router.push(`/sudoku/daily/${date}`)
						: daily.play(date, { replay: card.action === "replay" })
				}
				testID="sudoku-daily-archive-play"
			/>
		</Card>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		card: { gap: spacing.md },
		calendar: {
			gap: spacing.md,
			paddingVertical: spacing.md,
			paddingHorizontal: spacing.sm,
			marginHorizontal: -spacing.md,
		},
		// At 320pt, seven 44pt targets leave just 12pt for both edges.
		// Give the calendar the full screen and omit gaps in every row.
		compactCalendar: {
			marginHorizontal: -metrics.screenGutter,
			paddingHorizontal: spacing.xs,
		},
		compactWeek: { flexDirection: "row" },
		weeks: { gap: spacing.xxs },
		week: { flexDirection: "row", gap: spacing.xxs },
		letter: { ...columnStyle, textAlign: "center" },
		day: {
			...columnStyle,
			minHeight: metrics.hitTarget,
			borderRadius: radius.sm,
			alignItems: "center",
			justifyContent: "center",
		},
		number: { fontWeight: "600", fontVariant: ["tabular-nums"] },
		solved: { backgroundColor: colors.greenDim },
		solvedText: { color: colors.green },
		progress: { backgroundColor: colors.accentDim },
		progressText: { color: colors.accent },
		open: { borderWidth: 1, borderColor: colors.borderStrong },
		openText: {},
		today: { borderWidth: 2, borderColor: colors.accent },
		// Above the neighbours its outline runs over.
		selected: {
			outlineWidth: 2,
			outlineOffset: 2,
			outlineStyle: "solid",
			outlineColor: colors.text,
			zIndex: 1,
		},
		legend: {
			flexDirection: "row",
			flexWrap: "wrap",
			columnGap: spacing.lg,
			rowGap: spacing.xs,
		},
		entry: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
		mark: {
			width: 14,
			height: 14,
			borderRadius: 4,
			alignItems: "center",
			justifyContent: "center",
		},
		dayText: { gap: spacing.xs },
	});
