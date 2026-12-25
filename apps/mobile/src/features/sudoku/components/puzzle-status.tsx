import { ResultScreen } from "../../profile/results/result-screen";
/**
 * Above the board: the clock and a one-line status, and the solved banner
 * once the puzzle is done.
 */

import { formatElapsed } from "@arcadeclub/core/elapsed";
import type { SudokuStatus } from "@arcadeclub/core/sudoku";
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
import { Icon } from "../../../ui/icon";
import { AppText } from "../../../ui/text";

export function PuzzleStatus({
	status,
	elapsed,
	detail,
	onNewPuzzle,
}: {
	status: SudokuStatus;
	elapsed: number;
	detail?: string;
	onNewPuzzle: () => void;
}) {
	const { t } = useI18n();
	const copy = t.games.sudoku.game;
	const tokens = useTokens();
	const styles = useThemedStyles(createStyles);
	const time = formatElapsed(elapsed);

	if (status === "completed") {
		return (
			<View style={styles.solved} accessibilityLiveRegion="polite">
				<ResultScreen
					result={{
						game: "sudoku",
						celebrate: true,
						title: copy.solvedTitle,
						shareText: `Sudoku · ${time}`,
					}}
				>
					<AppText variant="secondary">
						{fmt(copy.completedIn, { time })}
					</AppText>
				</ResultScreen>
				<Button label={copy.startAnotherPuzzle} onPress={onNewPuzzle} compact />
			</View>
		);
	}

	return (
		<View style={styles.row}>
			<View
				style={styles.clock}
				accessible
				accessibilityLabel={fmt(copy.timer, { time })}
			>
				<Icon ios="timer" android="timer" size={16} color={tokens.textMuted} />
				<AppText variant="control" style={styles.digits}>
					{time}
				</AppText>
			</View>
			{detail ? (
				<AppText variant="caption" style={styles.grow}>
					{detail}
				</AppText>
			) : null}
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
		grow: { flex: 1 },
		clock: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.xs,
			paddingHorizontal: spacing.md,
			paddingVertical: spacing.xs,
			borderRadius: radius.pill,
			backgroundColor: colors.surface,
		},
		digits: { fontVariant: ["tabular-nums"] },
		solved: {
			gap: spacing.md,
			padding: spacing.lg,
			borderRadius: radius.lg,
			backgroundColor: colors.greenDim,
		},
	});
