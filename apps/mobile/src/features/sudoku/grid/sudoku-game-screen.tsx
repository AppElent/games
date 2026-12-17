/**
 * A Classic or Killer puzzle in play.
 */
import { describeHint } from "@arcadeclub/core/sudoku-hints";
import { nextTapMode } from "@arcadeclub/core/sudoku-input";
import { StyleSheet, View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import {
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { Button } from "../../../ui/button";
import { AppText } from "../../../ui/text";
import { Toggle } from "../../../ui/toggle";
import { PuzzleFrame } from "../components/puzzle-frame";
import { PuzzleRestartButton } from "../components/puzzle-restart-button";
import { saveTitle } from "../components/puzzle-title";
import { useBoardSize } from "../components/use-board-size";
import { useDailyFinish } from "../daily/use-daily-finish";
import type { GridSave } from "../saves/sudoku-save-store";
import { SudokuBoard } from "./sudoku-board";
import { SudokuInputSettingsPanel } from "./sudoku-input-settings-panel";
import { SudokuKeypad } from "./sudoku-keypad";
import { useSudokuGame } from "./use-sudoku-game";
import { useSudokuInputSettings } from "./use-sudoku-input-settings";

export function SudokuGameScreen({ save }: { save: GridSave }) {
	const { t } = useI18n();
	const copy = t.games.sudoku;
	const tokens = useTokens();
	const styles = useThemedStyles(createStyles);
	const [inputSettings, setInputSettings] = useSudokuInputSettings();
	const game = useSudokuGame(save, inputSettings);
	const { status } = game.session;
	useDailyFinish(save, status);
	const { size, wide } = useBoardSize(400);

	const controls =
		status === "completed" ? null : (
			<View style={styles.controls}>
				{game.hint || game.noHint ? (
					<View style={styles.hint} accessibilityLiveRegion="polite">
						<View style={styles.hintHead}>
							<View style={styles.hintTitle}>
								<AppText variant="label" style={{ color: tokens.orange }}>
									{(game.hint && game.hintLevel >= 2 && !game.hint.aboveMaxLevel
										? describeHint(game.hint, game.hintLevel, copy.hints).title
										: copy.game.hintFallbackTitle
									).toUpperCase()}
								</AppText>
								{game.hint &&
								inputSettings.showHintLevel &&
								game.hint.technique !== "mistake" ? (
									<View style={styles.badge}>
										<AppText variant="caption" style={styles.badgeText}>
											{copy.inputSettings.hintLevels[game.hint.level]}
										</AppText>
									</View>
								) : null}
							</View>
							<Button
								variant="plain"
								compact
								label={copy.game.dismissHint}
								onPress={game.dismissHint}
							/>
						</View>
						{game.hint?.aboveMaxLevel ? (
							<>
								<AppText variant="secondary" tone="default">
									{fmt(copy.game.hintAboveMax, {
										needed: copy.game.hintNeeds[game.hint.level],
										max: copy.game.hintMax[inputSettings.hintsUpTo],
									})}
								</AppText>
								<Button
									variant="secondary"
									compact
									label={copy.game.showHintAnyway}
									onPress={game.requestHint}
									style={styles.start}
								/>
							</>
						) : game.hint ? (
							<>
								<AppText variant="secondary" tone="default">
									{describeHint(game.hint, game.hintLevel, copy.hints).text}
								</AppText>
								{game.hintLevel < 3 ? (
									<Button
										variant="secondary"
										compact
										label={copy.game.tellMeMore}
										onPress={game.requestHint}
										style={styles.start}
									/>
								) : null}
							</>
						) : (
							<AppText variant="secondary" tone="default">
								{copy.game.noHint}
							</AppText>
						)}
					</View>
				) : null}
				<SudokuKeypad
					mode={game.mode}
					onModeChange={game.setMode}
					onDigit={game.enter}
					onColor={game.mark}
					onErase={game.erase}
					onUndo={game.undo}
					onRedo={game.redo}
					onHint={game.requestHint}
					canUndo={game.canUndo}
					canRedo={game.canRedo}
					digitCounts={game.digitCounts}
					disabled={status !== "active"}
				/>
				<View style={styles.options}>
					<View style={styles.toggle}>
						<Toggle
							value={game.autoCleanup}
							onValueChange={game.setAutoCleanup}
							trackColor={{ true: tokens.accent, false: tokens.surface2 }}
							accessibilityLabel={copy.game.autoCleanupLabel}
						/>
						<AppText variant="caption" style={styles.grow}>
							{copy.game.autoCleanupLabel}
						</AppText>
					</View>
					<PuzzleRestartButton
						body={copy.game.restartBody}
						onRestart={game.restart}
						disabled={status !== "active"}
					/>
				</View>
				<SudokuInputSettingsPanel
					settings={inputSettings}
					onChange={setInputSettings}
				/>
			</View>
		);

	return (
		<PuzzleFrame
			title={saveTitle(copy, save)}
			session={game.session}
			size={size}
			wide={wide}
			gap={spacing.md}
			board={
				<SudokuBoard
					board={game.board}
					size={size}
					selectedCell={game.selectedCell}
					onSelectCell={game.selectCell}
					onDeselect={game.deselect}
					conflicts={game.conflicts}
					hintCells={game.hintCells}
					hintLines={game.hintLines}
					hintTones={game.hintTones}
					cages={game.cages}
					hidden={status === "paused"}
					mode={game.mode}
					cornerLayout={inputSettings.cornerLayout}
					canCycle={
						status === "active" &&
						nextTapMode(game.mode, inputSettings) !== game.mode
					}
				/>
			}
			beside={controls}
		/>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		controls: { gap: spacing.md },
		hint: {
			gap: spacing.sm,
			padding: spacing.lg,
			borderRadius: radius.md,
			backgroundColor: colors.orangeDim,
		},
		hintHead: {
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "space-between",
		},
		hintTitle: {
			flexDirection: "row",
			flexWrap: "wrap",
			alignItems: "center",
			gap: spacing.sm,
			flexShrink: 1,
		},
		badge: {
			borderRadius: radius.pill,
			borderWidth: 1,
			borderColor: colors.orange,
			paddingHorizontal: spacing.sm,
		},
		badgeText: { color: colors.orange, fontWeight: "700" },
		start: { alignSelf: "flex-start" },
		options: {
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "space-between",
			gap: spacing.md,
		},
		toggle: {
			flex: 1,
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.sm,
		},
		grow: { flex: 1 },
	});
