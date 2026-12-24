/** A solved daily: its result, what it did for the streak, and its share text. */
import { dailyCompletion } from "@arcadeclub/core/sudoku-daily-view";
import { Redirect, Stack, useRouter } from "expo-router";
import { Share, StyleSheet, View } from "react-native";
import { bestEffort } from "../../../observability/report";
import {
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
import { Notice } from "../../../ui/notice";
import { Screen } from "../../../ui/screen";
import { AppText } from "../../../ui/text";
import { FriendsTodayCard } from "../../friends/today/friends-today-card";
import { CheckIcon, DailyStrip, FlameIcon } from "./daily-parts";
import { useDailyCopy, useSudokuDaily } from "./use-sudoku-daily";

export function DailyCompletionScreen({ date }: { date: string }) {
	const router = useRouter();
	const tokens = useTokens();
	const styles = useThemedStyles(createStyles);
	const copy = useDailyCopy();
	const { daily } = copy.sudoku;
	const loaded = useSudokuDaily();
	const title = <Stack.Screen options={{ title: daily.navTitle }} />;
	if (!loaded) {
		return (
			<>
				{title}
				<CenteredState loading title={daily.loading} />
			</>
		);
	}
	const view = dailyCompletion(copy, loaded.history, loaded.today, date);
	// Not solved, or not a daily at all: the archive is where to pick one.
	if (!view) return <Redirect href="/sudoku/daily" />;
	return (
		<>
			{title}
			<Screen>
				<View style={styles.head}>
					<View style={styles.check}>
						<CheckIcon size={24} />
					</View>
					<View style={styles.grow}>
						<AppText variant="title" accessibilityRole="header">
							{daily.doneTitle}
						</AppText>
						<AppText variant="secondary">{view.subtitle}</AppText>
					</View>
				</View>
				<View style={styles.row}>
					{view.stats.map(({ label, value }) => (
						<Card key={label} style={styles.stat}>
							<View accessible accessibilityLabel={`${label}: ${value}`}>
								<AppText variant="label" style={styles.statLabel}>
									{label}
								</AppText>
								<AppText variant="title" style={styles.tabular}>
									{value}
								</AppText>
							</View>
						</Card>
					))}
				</View>
				{view.streak ? (
					<Card style={styles.card}>
						<View style={styles.streakHead}>
							<View style={styles.streak}>
								<FlameIcon size={20} color={tokens.orange} />
								<AppText variant="heading" style={styles.orange}>
									{view.streak.label}
								</AppText>
							</View>
							{view.streak.newBest ? (
								<View style={styles.pill}>
									<AppText variant="label" style={styles.orange}>
										{daily.newBest}
									</AppText>
								</View>
							) : (
								<AppText variant="secondary">{view.streak.bestLabel}</AppText>
							)}
						</View>
						<DailyStrip strip={view.streak.strip} />
					</Card>
				) : (
					<Card>
						<View style={styles.streak}>
							<FlameIcon size={20} color={tokens.textMuted} />
							<AppText variant="heading" style={styles.shrink}>
								{view.staysLabel}
							</AppText>
						</View>
						<AppText variant="secondary">{daily.archiveNoCount}</AppText>
					</Card>
				)}
				{loaded.signedIn ? (
					<FriendsTodayCard date={date} seconds={view.seconds} />
				) : (
					<Notice
						tone="info"
						icon={
							<Icon
								ios="person.crop.circle"
								android="account_circle"
								size={20}
								color={tokens.accent}
							/>
						}
						message={daily.guestPhone}
						action={{
							label: daily.signIn,
							onPress: () => router.push("/sign-in"),
						}}
					/>
				)}
				<View style={styles.share}>
					<AppText variant="label" accessibilityRole="header">
						{daily.shareLabel}
					</AppText>
					<View style={styles.shareText}>
						<AppText variant="secondary" tone="default">
							{view.shareText}
						</AppText>
					</View>
				</View>
				<Button
					label={daily.share}
					icon={
						<Icon
							ios="square.and.arrow.up"
							android="share"
							size={18}
							color={tokens.onAccent}
						/>
					}
					onPress={() => bestEffort(Share.share({ message: view.shareText }))}
					testID="sudoku-daily-share"
				/>
				<View style={styles.row}>
					<Button
						variant="secondary"
						label={daily.archiveTitle}
						onPress={() => router.dismissTo("/sudoku/daily")}
						style={styles.secondary}
					/>
					<Button
						variant="secondary"
						label={daily.done}
						onPress={() => router.dismissTo("/sudoku")}
						style={styles.secondary}
					/>
				</View>
			</Screen>
		</>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
		check: {
			width: 48,
			height: 48,
			borderRadius: radius.md,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: colors.greenDim,
		},
		grow: { flex: 1, gap: spacing.xxs },
		row: { flexDirection: "row", gap: spacing.sm },
		stat: { flex: 1, padding: spacing.md },
		statLabel: { fontWeight: "500", letterSpacing: 0 },
		tabular: { fontVariant: ["tabular-nums"] },
		card: { gap: spacing.md },
		streakHead: {
			flexDirection: "row",
			flexWrap: "wrap",
			alignItems: "center",
			justifyContent: "space-between",
			gap: spacing.sm,
		},
		streak: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
		shrink: { flexShrink: 1 },
		orange: { color: colors.orange },
		pill: {
			borderRadius: radius.pill,
			borderWidth: 1,
			borderColor: colors.orange,
			paddingHorizontal: spacing.md,
			paddingVertical: spacing.xxs,
		},
		share: { gap: spacing.sm },
		shareText: {
			borderRadius: radius.md,
			padding: spacing.md,
			backgroundColor: colors.surface2,
		},
		secondary: {
			flex: 1,
			paddingHorizontal: spacing.md,
			backgroundColor: "transparent",
		},
	});
