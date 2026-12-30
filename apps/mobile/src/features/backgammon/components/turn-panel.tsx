/**
 * Whose turn it is, the dice, what to do next and the turn's actions. Sits
 * under the board in portrait and beside it in landscape.
 *
 * Beside the board on a landscape phone with large text, the message and the
 * stake wrap over several lines and would push the actions below the fold, so
 * the actions come straight after the heading there (APP-2325).
 */
import type { BackgammonColor } from "@arcadeclub/core/backgammon";
import { type ReactNode, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import {
	backgammonColors as board,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
} from "../../../theme";
import { AppText } from "../../../ui/text";
import { useSpokenChange } from "../../../ui/use-spoken-change";
import { DiceRow } from "../board/dice-row";

const NARROW_WIDTH = 300;
/** Above the largest standard iOS text size (1.35), from the first accessibility size. */
const LARGE_TEXT_SCALE = 1.5;

export function TurnPanel({
	color,
	heading,
	message,
	detail,
	dice,
	used,
	children,
}: {
	color: BackgammonColor;
	heading: string;
	message: string | null;
	/** A standing fact under the message, such as the cube's stake and owner. */
	detail?: string;
	dice: number[];
	used: boolean[];
	children?: ReactNode;
}) {
	const styles = useThemedStyles(createStyles);
	useSpokenChange(heading);
	useSpokenChange(message);
	const [narrow, setNarrow] = useState(false);
	const window = useWindowDimensions();
	const actionsFirst =
		window.width > window.height && window.fontScale >= LARGE_TEXT_SCALE;
	// Beside the heading, doubles (or any dice in a narrow column) would squeeze it onto two lines.
	const diceOwnRow = dice.length > 2 || (narrow && dice.length > 0);
	const diceRow = <DiceRow dice={dice} used={used} size={32} />;
	const actions = children ? (
		<View style={styles.actions} testID="bg-actions">
			{children}
		</View>
	) : null;
	return (
		<View
			style={styles.panel}
			onLayout={(event) =>
				setNarrow(event.nativeEvent.layout.width < NARROW_WIDTH)
			}
		>
			<View style={styles.head}>
				<View
					style={[
						styles.swatch,
						color === "white" ? styles.white : styles.black,
					]}
				/>
				<AppText
					variant="heading"
					style={styles.grow}
					accessibilityRole="header"
					accessibilityLiveRegion="polite"
					testID="bg-turn"
				>
					{heading}
				</AppText>
				{diceOwnRow ? null : diceRow}
			</View>
			{diceOwnRow ? diceRow : null}
			{actionsFirst ? actions : null}
			{message ? (
				<AppText variant="secondary" accessibilityLiveRegion="polite">
					{message}
				</AppText>
			) : null}
			{detail ? (
				<AppText variant="caption" testID="bg-cube">
					{detail}
				</AppText>
			) : null}
			{actionsFirst ? null : actions}
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		panel: {
			gap: spacing.md,
			padding: spacing.lg,
			borderRadius: radius.lg,
			backgroundColor: colors.surface,
			borderWidth: StyleSheet.hairlineWidth,
			borderColor: colors.border,
		},
		head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
		swatch: { width: 22, height: 22, borderRadius: 11, borderWidth: 1 },
		white: {
			backgroundColor: board.checkerWhite,
			borderColor: board.checkerWhiteEdge,
		},
		black: {
			backgroundColor: board.checkerBlack,
			borderColor: colors.borderStrong,
		},
		grow: { flex: 1 },
		actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
	});
