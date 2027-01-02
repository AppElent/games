/**
 * The turn panel both match screens show under the board: the heading (or
 * who won), the dice, the next hint, and Roll or End turn when this phone may
 * act. With the doubling cube it also shows the stake, Double before a roll,
 * and Take or Pass while a double waits. Each screen adds its own finished
 * action and extra buttons.
 */
import {
	type BackgammonColor,
	type BackgammonTurnState,
	canEndBackgammonTurn,
} from "@arcadeclub/core/backgammon";
import type { ResultPlayer } from "@arcadeclub/core/game-result";
import { backgammonScore } from "@arcadeclub/core/game-result";
import type { ReactNode } from "react";
import { haptics } from "../../../feedback/haptics";
import { fmt, useI18n } from "../../../i18n";
import { Button } from "../../../ui/button";
import { useSpokenChange } from "../../../ui/use-spoken-change";
import { ResultScreen } from "../../profile/results/result-screen";
import { colorLabel } from "./color-label";
import { TurnPanel } from "./turn-panel";

/** The cube in a game played with it; handlers only for what this phone may do now. */
export type MatchPanelCube = {
	value: number;
	owner?: BackgammonColor;
	/** Set while a double waits for an answer: the side that offered it. */
	offeredBy?: BackgammonColor;
	onDouble?: () => void;
	onTake?: () => void;
	onPass?: () => void;
};

export function MatchPanel({
	turn,
	winner,
	heading,
	message,
	canAct,
	busy,
	onRoll,
	onEndTurn,
	finishedAction,
	cube,
	children,
}: {
	turn: BackgammonTurnState;
	/** Set once the match is over: who won and how to say it. */
	winner: (ResultPlayer & { color: BackgammonColor; isYou?: boolean }) | null;
	/** The heading while the match is still on. */
	heading: string;
	message: string | null;
	/** Whether this phone plays the current turn. */
	canAct: boolean;
	busy?: boolean;
	onRoll: () => void;
	onEndTurn: () => void;
	/** What to offer once someone has won (a new match, a rematch). */
	finishedAction: ReactNode;
	cube?: MatchPanelCube;
	children?: ReactNode;
}) {
	const { t } = useI18n();
	const copy = t.games.backgammon;
	const winnerTitle = !winner
		? null
		: winner.isYou
			? copy.waitingRoom.youWon
			: fmt(copy.waitingRoom.winsTheMatch, { name: winner.name });
	// The result replaces TurnPanel and has no live region.
	useSpokenChange(winnerTitle, { liveRegion: false });
	useSpokenChange(winner && cube ? message : null, { liveRegion: false });
	if (winner && winnerTitle)
		return (
			<ResultScreen
				result={{
					game: "backgammon",
					finalScore: cube && message ? message : backgammonScore(t, turn.off),
					title: winnerTitle,
					winners: [winner],
					celebrate: winner.isYou,
				}}
			>
				{finishedAction}
				{children}
			</ResultScreen>
		);
	return (
		<TurnPanel
			color={
				cube?.offeredBy
					? cube.offeredBy === "white"
						? "black"
						: "white"
					: turn.activeColor
			}
			heading={heading}
			message={message}
			detail={
				cube &&
				(cube.owner
					? fmt(copy.cube.owned, {
							value: cube.value,
							color: colorLabel(copy, cube.owner),
						})
					: fmt(copy.cube.middle, { value: cube.value }))
			}
			dice={turn.dice}
			used={turn.used}
		>
			{cube?.onTake && cube.onPass ? (
				<>
					<Button
						label={copy.cube.takeButton}
						onPress={cube.onTake}
						busy={busy}
						testID="bg-take"
					/>
					<Button
						variant="secondary"
						label={copy.cube.passButton}
						onPress={cube.onPass}
						busy={busy}
						testID="bg-pass"
					/>
				</>
			) : !canAct ? null : turn.dice.length === 0 ? (
				<Button
					label={copy.board.rollButton}
					onPress={() => {
						haptics.valueEntered();
						onRoll();
					}}
					busy={busy}
					testID="bg-roll"
				/>
			) : canEndBackgammonTurn(turn) ? (
				<Button
					label={copy.board.endTurnButton}
					onPress={onEndTurn}
					busy={busy}
					testID="bg-end-turn"
				/>
			) : null}
			{cube?.onDouble ? (
				<Button
					variant="secondary"
					label={fmt(copy.cube.doubleButton, { value: cube.value * 2 })}
					onPress={cube.onDouble}
					busy={busy}
					testID="bg-double"
				/>
			) : null}
			{children}
		</TurnPanel>
	);
}
