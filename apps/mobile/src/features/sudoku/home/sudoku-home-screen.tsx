/**
 * Sudoku hub: today's daily, pick a game type and a difficulty to start, or pick up a
 * puzzle: one saved on this phone, or, signed in, one from the account.
 */
import { formatElapsed } from "@arcadeclub/core/elapsed";
import {
	SUDOKU_DIFFICULTIES,
	SUDOKU_VARIANTS,
	type SudokuDifficulty,
	type SudokuVariant,
} from "@arcadeclub/core/sudoku";
import { useAuth } from "@clerk/expo";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
	ActivityIndicator,
	Alert,
	Pressable,
	StyleSheet,
	View,
} from "react-native";
import { sudokuScanner } from "../../../../modules/sudoku-scanner";
import { haptics } from "../../../feedback/haptics";
import { fmt, useI18n } from "../../../i18n";
import { relativeTime } from "../../../i18n/relative-time";
import { reportError } from "../../../observability/report";
import { metrics, opacity, spacing, useTokens } from "../../../theme";
import { Card } from "../../../ui/card";
import { Icon } from "../../../ui/icon";
import { Notice } from "../../../ui/notice";
import { Segmented } from "../../../ui/segmented";
import { AppText } from "../../../ui/text";
import { GameScreen } from "../../play/game-header";
import { DailyCard } from "../daily/daily-card";
import { sudokuSaveHref, writeSudokuSave } from "../saves/sudoku-save-store";
import { createSudokuSaveAfterPaint } from "./create-sudoku-save";
import { removeSudokuRow, type SudokuListRow } from "./sudoku-list";
import { SudokuRulesSheet } from "./sudoku-rules-sheet";
import { useSudokuList } from "./use-sudoku-list";

export function SudokuHomeScreen() {
	const router = useRouter();
	const tokens = useTokens();
	const { t, locale } = useI18n();
	const copy = t.games.sudoku;
	const [variant, setVariant] = useState<SudokuVariant>("classic");
	const [busy, setBusy] = useState<SudokuDifficulty | null>(null);
	const [failed, setFailed] = useState(false);
	const [rulesOpen, setRulesOpen] = useState(false);
	const openRules = useCallback(() => setRulesOpen(true), []);
	const { userId } = useAuth();
	const { rows, signedIn, refresh } = useSudokuList(copy);

	async function start(difficulty: SudokuDifficulty) {
		if (busy) return;
		setBusy(difficulty);
		setFailed(false);
		try {
			const save = await createSudokuSaveAfterPaint(variant, difficulty);
			// Signed in, it is the account's from the first move.
			writeSudokuSave(
				signedIn && userId
					? { ...save, cloud: { userId, synced: false } }
					: save,
			);
			router.push(sudokuSaveHref(save.id));
		} catch (error) {
			reportError(error);
			setFailed(true);
			haptics.actionFailed();
		} finally {
			setBusy(null);
		}
	}

	function confirmDelete(row: SudokuListRow) {
		const title = row.inAccount
			? copy.saved.removeTitle
			: copy.saved.deleteTitle;
		const body = row.inAccount
			? copy.saved.removeAccountBody
			: copy.saved.deleteBody;
		Alert.alert(title, body, [
			{ text: t.common.actions.cancel, style: "cancel" },
			{
				text: row.inAccount ? t.play.remove : t.common.actions.delete,
				style: "destructive",
				onPress: () => {
					removeSudokuRow(row);
					refresh();
				},
			},
		]);
	}

	return (
		<GameScreen id="sudoku" onRules={openRules}>
			<DailyCard />
			<View style={styles.group}>
				<AppText variant="label" accessibilityRole="header">
					{copy.newGame.gameTypeLegend.toUpperCase()}
				</AppText>
				<Segmented
					accessibilityLabel={copy.newGame.gameTypeLegend}
					options={SUDOKU_VARIANTS.map((value) => ({
						value,
						label: copy.variant[value],
					}))}
					value={variant}
					onChange={(next) => {
						haptics.selectionChanged();
						setVariant(next);
					}}
					testID="sudoku-variant"
				/>
				<AppText variant="secondary">
					{copy.newGame.variantBlurbs[variant]}
				</AppText>
			</View>
			<View style={styles.group}>
				{SUDOKU_DIFFICULTIES.map((difficulty) => (
					<Card
						key={difficulty}
						onPress={() => start(difficulty)}
						accessibilityLabel={`${copy.difficulty[difficulty]}, ${copy.newGame.difficultyBlurbs[difficulty][variant]}`}
						testID={`sudoku-start-${difficulty}`}
					>
						<View style={styles.row}>
							<View style={styles.grow}>
								<AppText variant="heading">
									{copy.difficulty[difficulty]}
								</AppText>
								<AppText variant="secondary">
									{copy.newGame.difficultyBlurbs[difficulty][variant]}
								</AppText>
							</View>
							{busy === difficulty ? (
								<ActivityIndicator color={tokens.accent} />
							) : (
								<Icon
									ios="play.fill"
									android="play_arrow"
									size={18}
									color={tokens.accent}
								/>
							)}
						</View>
					</Card>
				))}
				{sudokuScanner ? (
					<Card
						onPress={() => router.push("/sudoku/scan")}
						accessibilityLabel={`${copy.scan.pageHeading}, ${copy.scan.entryBlurb}`}
						testID="sudoku-scan"
					>
						<View style={styles.row}>
							<View style={styles.grow}>
								<AppText variant="heading">{copy.scan.pageHeading}</AppText>
								<AppText variant="secondary">{copy.scan.entryBlurb}</AppText>
							</View>
							<Icon
								ios="camera.viewfinder"
								android="document_scanner"
								size={20}
								color={tokens.accent}
							/>
						</View>
					</Card>
				) : null}
				<Notice message={failed ? copy.newGame.couldNotStart : null} />
				<AppText variant="caption">
					{signedIn ? copy.newGame.syncNote : copy.newGame.offlineNote}
				</AppText>
			</View>
			<View style={styles.group}>
				<AppText variant="label" accessibilityRole="header">
					{copy.newGame.yourPuzzles.toUpperCase()}
				</AppText>
				{rows.length === 0 ? (
					<AppText variant="secondary">{copy.saved.empty}</AppText>
				) : (
					rows.map((save) => {
						const solved = save.status === "completed";
						const progress =
							save.elapsedSeconds === undefined
								? solved
									? copy.saved.solvedOnAccount
									: copy.saved.inProgressOnAccount
								: fmt(solved ? copy.saved.solved : copy.saved.inProgress, {
										time: formatElapsed(save.elapsedSeconds),
									});
						const title = save.title;
						const detail = [
							progress,
							relativeTime(t, locale, save.updatedAt),
							save.waitingToSync ? copy.saved.waitingToSync : null,
						]
							.filter(Boolean)
							.join(" · ");
						return (
							<Card key={save.id} style={styles.savedCard}>
								<View style={styles.row}>
									<Pressable
										accessibilityRole="button"
										accessibilityLabel={`${title}, ${detail}`}
										onPress={() => router.push(sudokuSaveHref(save.id))}
										style={({ pressed }) => [
											styles.savedMain,
											pressed && { opacity: opacity.pressed },
										]}
									>
										<View style={styles.grow}>
											<AppText variant="body">{title}</AppText>
											<AppText variant="caption">{detail}</AppText>
										</View>
										{save.status === "completed" ? (
											<Icon
												ios="checkmark.seal.fill"
												android="verified"
												size={20}
												color={tokens.green}
											/>
										) : null}
									</Pressable>
									<Pressable
										accessibilityRole="button"
										accessibilityLabel={`${save.inAccount ? t.play.remove : t.common.actions.delete}: ${title}`}
										onPress={() => confirmDelete(save)}
										hitSlop={8}
										style={({ pressed }) => [
											styles.deleteButton,
											pressed && { opacity: opacity.pressed },
										]}
									>
										<Icon
											ios="trash"
											android="delete"
											size={18}
											color={tokens.textMuted}
										/>
									</Pressable>
								</View>
							</Card>
						);
					})
				)}
			</View>
			<SudokuRulesSheet open={rulesOpen} onClose={() => setRulesOpen(false)} />
		</GameScreen>
	);
}

const styles = StyleSheet.create({
	group: { gap: spacing.md },
	row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
	grow: { flex: 1, gap: spacing.xxs },
	savedCard: { paddingVertical: spacing.xs, paddingRight: spacing.xs },
	savedMain: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
		paddingVertical: spacing.sm,
	},
	deleteButton: {
		width: metrics.hitTarget,
		height: metrics.hitTarget,
		alignItems: "center",
		justifyContent: "center",
	},
});
