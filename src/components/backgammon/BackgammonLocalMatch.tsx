import {
	type BackgammonMovePlan,
	type BackgammonStep,
	canEndBackgammonTurn,
	getBackgammonWinner,
	rollBackgammonDice,
} from "@arcadeclub/core/backgammon";
import {
	type BackgammonComputer,
	COMPUTER_COLOR,
	computerAction,
	isComputerTurn,
	LOCAL_OPTION_KEYS,
	type LocalMatch,
	type LocalMatchAction,
	newLocalMatch,
	reduceLocalMatch,
	restartLocalMatch,
} from "@arcadeclub/core/backgammon-local";
import { backgammonSituations } from "@arcadeclub/core/coach";
import { backgammonScore } from "@arcadeclub/core/game-result";
import { useEffect, useRef, useState } from "react";
import {
	BackgammonBoard,
	type BackgammonOptionKey,
} from "#/components/backgammon/BackgammonBoard";
import { BackgammonRulesSheet } from "#/components/backgammon/BackgammonRulesSheet";
import { BackgammonStage } from "#/components/backgammon/BackgammonStage";
import { colorLabel } from "#/components/backgammon/color-label";
import { CoachTip } from "#/components/games/CoachTip";
import { FullscreenGameShell } from "#/components/games/FullscreenGameShell";
import { MatchStatus } from "#/components/games/match/MatchStage";
import { ResultScreen } from "#/components/games/ResultScreen";
import {
	type LocalBackgammonMode,
	loadLocalBackgammonGame,
	saveLocalBackgammonGame,
} from "#/lib/games/backgammon-local";
import { useCoach } from "#/lib/games/coach";
import { fmt, useMessages } from "#/lib/i18n";

/** A match against the computer opened without one set up plays at Normal. */
const FALLBACK_COMPUTER: BackgammonComputer = {
	color: COMPUTER_COLOR,
	strength: "normal",
};

/** How long the computer waits before each roll or checker, so it can be followed. */
const COMPUTER_PACE_MS = 650;

/**
 * A match on one device: two players taking turns (`local`), or the player
 * against the computer (`computer`). State lives in localStorage only — no
 * Convex session, no server traffic.
 */
export function BackgammonLocalMatch({
	mode = "local",
}: {
	mode?: LocalBackgammonMode;
}) {
	const messages = useMessages();
	const backgammon = messages.games.backgammon;
	const [match, setMatch] = useState<LocalMatch | null>(null);
	const [rulesOpen, setRulesOpen] = useState(false);
	const queue = useRef<BackgammonStep[]>([]);

	useEffect(() => {
		setMatch(
			loadLocalBackgammonGame(mode) ??
				newLocalMatch(
					Date.now(),
					undefined,
					mode === "computer" ? FALLBACK_COMPUTER : undefined,
				),
		);
	}, [mode]);

	useEffect(() => {
		if (match) {
			saveLocalBackgammonGame(match, mode);
		}
	}, [match, mode]);

	// The computer plays one action at a time, each a moment after the last.
	useEffect(() => {
		if (!match || !isComputerTurn(match)) return;
		const timer = window.setTimeout(() => {
			const next = computerAction(match, queue.current, Math.random);
			if (!next) return;
			queue.current = next.queue;
			setMatch((current) =>
				current === match
					? reduceLocalMatch(current, next.action, Date.now())
					: current,
			);
		}, COMPUTER_PACE_MS);
		return () => window.clearTimeout(timer);
	}, [match]);

	const player = match?.computer
		? match.computer.color === "white"
			? "black"
			: "white"
		: null;
	const coach = useCoach(
		"backgammon",
		match && player ? `backgammon:${match.startedAt ?? 0}` : null,
		match && player ? backgammonSituations(match.state, player) : [],
		match ? getBackgammonWinner(match.state.off) !== null : false,
	);

	if (!match) {
		return (
			<MatchStatus
				title={
					mode === "computer"
						? backgammon.computer.title
						: backgammon.localPlay.title
				}
				text={backgammon.localPlay.settingUp}
			/>
		);
	}

	const { state, history, future, options, computer } = match;
	const winner = getBackgammonWinner(state.off);
	const computerToMove = isComputerTurn(match);

	function dispatch(action: LocalMatchAction) {
		setMatch(
			(current) => current && reduceLocalMatch(current, action, Date.now()),
		);
	}

	function status() {
		if (computer) {
			if (winner) {
				return winner === computer.color
					? backgammon.computer.computerWon
					: backgammon.computer.youWon;
			}
			return computerToMove ? backgammon.computer.thinking : undefined;
		}
		return winner
			? fmt(backgammon.localPlay.bornOffAll, {
					color: colorLabel(backgammon.localPlay, winner),
				})
			: undefined;
	}

	function handlePlan(plan: BackgammonMovePlan) {
		dispatch({ type: "move", plan, dice: rollBackgammonDice() });
	}

	function handleRoll() {
		dispatch({ type: "roll", dice: rollBackgammonDice() });
	}

	function handleEndTurn() {
		dispatch({ type: "endTurn", dice: rollBackgammonDice() });
	}

	function handleUndo() {
		dispatch({ type: "undo" });
	}

	function handleRedo() {
		dispatch({ type: "redo" });
	}

	function handleReset() {
		queue.current = [];
		const now = Date.now();
		const dice = rollBackgammonDice();
		setMatch((current) => current && restartLocalMatch(current, now, dice));
	}

	function handleToggleOption(key: BackgammonOptionKey) {
		dispatch({
			type: "setOption",
			key,
			value: !options[key],
			dice: rollBackgammonDice(),
		});
	}

	return (
		<FullscreenGameShell
			title={computer ? backgammon.computer.title : backgammon.localPlay.title}
			onRestart={handleReset}
		>
			<BackgammonStage
				align="top"
				board={
					<BackgammonBoard
						state={state}
						interactive={!winner && !computerToMove}
						canRoll={
							!winner &&
							!computerToMove &&
							state.dice.length === 0 &&
							!options.autoRoll
						}
						canEndTurn={
							!winner && !computerToMove && canEndBackgammonTurn(state)
						}
						options={options}
						optionKeys={LOCAL_OPTION_KEYS}
						onToggleOption={handleToggleOption}
						onPlan={handlePlan}
						onRoll={handleRoll}
						onEndTurn={handleEndTurn}
						onUndo={handleUndo}
						onRedo={handleRedo}
						onReset={handleReset}
						canUndo={!computerToMove && history.length > 0}
						canRedo={!computerToMove && future.length > 0}
						statusOverride={status()}
					/>
				}
			>
				<div className="px-3 pb-2">
					{winner ? (
						<ResultScreen
							result={{
								game: "backgammon",
								finalScore: backgammonScore(messages, state.off),
								title: status() ?? backgammon.localPlay.title,
								winners: [{ name: colorLabel(backgammon.localPlay, winner) }],
								celebrate: Boolean(computer && winner !== computer.color),
							}}
						/>
					) : null}
					<div className="mb-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
						{computer ? (
							<p className="text-xs text-slate-400">
								{fmt(backgammon.computer.youPlay, {
									strength: messages.common.botStrength[computer.strength],
								})}
							</p>
						) : null}
						<button
							type="button"
							onClick={() => setRulesOpen(true)}
							className="min-h-11 rounded-xl club-btn-outline bg-slate-900/70 px-4 text-sm font-bold text-white"
						>
							{backgammon.rules.button}
						</button>
					</div>
					{computer ? (
						<CoachTip
							text={coach.tip ? backgammon.coach[coach.tip] : null}
							onDismiss={coach.dismiss}
							onSkip={coach.skip}
						/>
					) : null}
				</div>
			</BackgammonStage>
			<BackgammonRulesSheet
				open={rulesOpen}
				onClose={() => setRulesOpen(false)}
			/>
		</FullscreenGameShell>
	);
}
