/**
 * A match on one phone: two players taking turns (`local`), or the player
 * with White against the computer (`computer`). The board is drawn from
 * White's side; the turn panel says whose turn it is.
 */
import {
	type BackgammonColor,
	type BackgammonMovePlan,
	rollBackgammonDice,
} from "@arcadeclub/core/backgammon";
import {
	canDoubleLocal,
	canToggleCube,
	isComputerTurn,
	LOCAL_OPTION_KEYS,
	localMatchOutcome,
} from "@arcadeclub/core/backgammon-local";
import { cubeResultMessage } from "@arcadeclub/core/backgammon-messages";
import { backgammonSituations } from "@arcadeclub/core/coach";
import { useState } from "react";
import { fmt, useI18n } from "../../../i18n";
import { Button } from "../../../ui/button";
import { AppText } from "../../../ui/text";
import { CoachTip } from "../../coach/coach-tip";
import { useCoach } from "../../coach/use-coach";
import { BackgammonBoard } from "../board/backgammon-board";
import { useBoardSelection } from "../board/use-board-selection";
import { BoardScreen } from "../components/board-screen";
import { colorLabel } from "../components/color-label";
import { confirmNewMatch } from "../components/confirm-new-match";
import { MatchPanel } from "../components/match-panel";
import { OptionsPanel } from "../components/options-panel";
import { TURN_HINT_MESSAGE, turnHint } from "../components/turn-hint";
import { BackgammonRulesSheet } from "../rules/backgammon-rules-sheet";
import type { LocalMatchMode } from "./local-match-store";
import { useLocalMatch } from "./use-local-match";

/** Against the computer the player always has White. */
const PLAYER: BackgammonColor = "white";

export function LocalGameScreen({ mode = "local" }: { mode?: LocalMatchMode }) {
	const { t, locale } = useI18n();
	const copy = t.games.backgammon;
	const { match, dispatch, restartKeepingOptions } = useLocalMatch(mode);
	const [rulesOpen, setRulesOpen] = useState(false);
	const { state, options, computer, cube } = match;
	const outcome = localMatchOutcome(match);
	const winner = outcome?.winner ?? null;
	const computerToMove = isComputerTurn(match);
	const pending = cube?.offeredBy;
	const playerActs = !winner && !computerToMove;
	const names = {
		white: colorLabel(copy, "white"),
		black: colorLabel(copy, "black"),
	};
	const coach = useCoach(
		"backgammon",
		computer ? `backgammon:${match.startedAt ?? 0}` : null,
		computer ? backgammonSituations(state, PLAYER) : [],
		winner !== null,
	);

	const onPlan = (plan: BackgammonMovePlan) => {
		dispatch({ type: "move", plan, dice: rollBackgammonDice() });
	};
	const selection = useBoardSelection({
		state,
		interactive: playerActs && !pending,
		autoCombine: options.autoCombine,
		onPlan,
	});

	const hint = turnHint(state, selection.selected);
	const playMessage =
		selection.notice ?? (hint ? copy.board[TURN_HINT_MESSAGE[hint]] : null);
	const cubeMessage =
		cube && outcome
			? cubeResultMessage(locale, copy.cube, outcome, names)
			: cube && pending
				? computer
					? pending === computer.color
						? fmt(copy.cube.computerOffered, { value: cube.value * 2 })
						: copy.cube.computerThinking
					: fmt(copy.cube.offered, {
							color: names[pending],
							value: cube.value * 2,
							other: names[pending === "white" ? "black" : "white"],
						})
				: null;
	const message = cubeMessage
		? cubeMessage
		: !computer
			? playMessage
			: winner
				? winner === PLAYER
					? copy.computer.youWon
					: copy.computer.computerWon
				: computerToMove
					? copy.computer.thinking
					: playMessage;

	return (
		<BoardScreen
			title={computer ? copy.computer.title : t.catalog.backgammon.title}
			action={{
				label: t.common.endScreen.newGame,
				onPress: () => confirmNewMatch(t, restartKeepingOptions),
				testID: "bg-new-game",
			}}
			board={(width) => (
				<BackgammonBoard
					state={state}
					viewer="white"
					width={width}
					showNumbers={options.showNumbers}
					control={selection}
					testID="bg-board"
				/>
			)}
		>
			{computer ? (
				<AppText variant="secondary" testID="bg-computer-strength">
					{fmt(copy.computer.youPlay, {
						strength: t.common.botStrength[computer.strength],
					})}
				</AppText>
			) : null}
			<MatchPanel
				turn={state}
				winner={
					winner && {
						color: winner,
						name: colorLabel(copy, winner),
						isYou: computer ? winner === PLAYER : undefined,
					}
				}
				heading={
					(pending ? pending !== "white" : state.activeColor === "white")
						? copy.board.whiteToMove
						: copy.board.blackToMove
				}
				message={message}
				canAct={playerActs && !pending}
				cube={
					cube && {
						value: cube.value,
						owner: cube.owner,
						offeredBy: cube.offeredBy,
						onDouble:
							playerActs && canDoubleLocal(match)
								? () => dispatch({ type: "double" })
								: undefined,
						onTake:
							playerActs && pending
								? () => dispatch({ type: "take", dice: rollBackgammonDice() })
								: undefined,
						onPass:
							playerActs && pending
								? () => dispatch({ type: "pass" })
								: undefined,
					}
				}
				onRoll={() => dispatch({ type: "roll", dice: rollBackgammonDice() })}
				onEndTurn={() =>
					dispatch({ type: "endTurn", dice: rollBackgammonDice() })
				}
				finishedAction={
					<Button
						label={t.common.endScreen.newGame}
						onPress={restartKeepingOptions}
					/>
				}
			>
				<Button
					variant="secondary"
					compact
					label={t.common.actions.undo}
					disabled={computerToMove || match.history.length === 0}
					onPress={() => dispatch({ type: "undo" })}
					testID="bg-undo"
				/>
				<Button
					variant="secondary"
					compact
					label={t.common.actions.redo}
					disabled={computerToMove || match.future.length === 0}
					onPress={() => dispatch({ type: "redo" })}
					testID="bg-redo"
				/>
			</MatchPanel>
			<CoachTip
				text={coach.tip ? copy.coach[coach.tip] : null}
				onDismiss={coach.dismiss}
				onSkip={coach.skip}
			/>
			<OptionsPanel
				options={options}
				keys={LOCAL_OPTION_KEYS}
				locked={canToggleCube(match) && !winner ? [] : ["doublingCube"]}
				onChange={(key, value) =>
					dispatch({
						type: "setOption",
						key,
						value,
						dice: rollBackgammonDice(),
					})
				}
			/>
			<Button
				variant="plain"
				label={copy.rules.button}
				onPress={() => setRulesOpen(true)}
				testID="bg-rules"
			/>
			<BackgammonRulesSheet
				open={rulesOpen}
				onClose={() => setRulesOpen(false)}
			/>
		</BoardScreen>
	);
}
