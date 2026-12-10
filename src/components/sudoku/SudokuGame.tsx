import { MAX_TITLE_LENGTH } from "@arcadeclub/core/sessions";
import type {
	SudokuAction,
	SudokuHistory,
	SudokuInputMode,
} from "@arcadeclub/core/sudoku-board";
import {
	applyAction,
	canRedo,
	canUndo,
	createHistory,
	deserializeBoard,
	effectiveGrid,
	redo,
	undo,
} from "@arcadeclub/core/sudoku-board";
import { localDailyDate } from "@arcadeclub/core/sudoku-daily";
import {
	describeHint,
	findHint,
	type HintHistory,
	hintHighlights,
	rememberHint,
	type SudokuHint,
} from "@arcadeclub/core/sudoku-hints";
import {
	nextTapMode,
	type SudokuInputSettings,
	tapCell,
} from "@arcadeclub/core/sudoku-input";
import {
	boardConflictsWithCages,
	isBoardSolved,
} from "@arcadeclub/core/sudoku-killer";
import { useMutation } from "convex/react";
import { RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	loadSudokuInputSettings,
	saveSudokuInputSettings,
} from "#/lib/games/sudoku-input-settings";
import { renameLocalSudokuSession } from "#/lib/games/sudoku-local";
import { fmt, useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { type DailyPlay, useDailyCounts } from "./daily/use-daily-counts";
import { CompletedBanner, PauseOverlay, PuzzleHeader } from "./PuzzleChrome";
import { SUDOKU_COLORS, SudokuBoard } from "./SudokuBoard";
import { SudokuInputSettingsPanel } from "./SudokuInputSettingsPanel";
import { SudokuKeypad } from "./SudokuKeypad";
import {
	bestEffort,
	type PuzzleMove,
	type PuzzleStateDoc,
	puzzleWrite,
	sudokuProgress,
	useSoloPuzzleSession,
} from "./useSoloPuzzleSession";

type SudokuGameProps = {
	sessionId: Id<"gameSessions">;
	title: string;
	state: PuzzleStateDoc;
	/** Another device has saved a newer board; reload it. */
	onStale: () => void;
	daily?: DailyPlay;
	move?: PuzzleMove;
};

export function SudokuGame({
	sessionId,
	title,
	state,
	onStale,
	daily,
	move,
}: SudokuGameProps) {
	const messages = useMessages();
	const sudoku = messages.games.sudoku;
	const rename = useMutation(api.sudoku.rename);
	const { status, elapsedLabel, isActive, scheduleSave, finish, togglePause } =
		useSoloPuzzleSession(sessionId, state, onStale, move);

	const [history, setHistory] = useState<SudokuHistory>(() =>
		createHistory(
			deserializeBoard({
				givens: state.givens,
				digits: state.digits,
				corner: state.cornerNotes,
				center: state.centerNotes,
				colors: state.colors,
			}),
		),
	);
	const [selectedCell, setSelectedCell] = useState<number | null>(null);
	const [mode, setMode] = useState<SudokuInputMode>("digit");
	// Rendered only once the Convex bundle has loaded, so never on the server.
	const [inputSettings, setInputSettings] = useState(loadSudokuInputSettings);
	// Set when a tap or Space cycles the mode, so screen readers hear it.
	const [modeAnnounced, setModeAnnounced] = useState(false);
	const [autoCleanup, setAutoCleanup] = useState(state.autoCleanup);
	const [hint, setHint] = useState<SudokuHint | null>(null);
	const [hintLevel, setHintLevel] = useState<1 | 2 | 3>(1);
	// Set when the last Hint press found no step, so the card says so.
	const [noHint, setNoHint] = useState(false);
	// Eliminations of hints explained in full, so the next hint moves on.
	const hintHistory = useRef<HintHistory>([]);
	// The board the shown hint was found on: undo and redo keep the hint open.
	const hintGrid = useRef<number[]>([]);
	const [editingTitle, setEditingTitle] = useState(false);
	const [titleDraft, setTitleDraft] = useState(title);

	const counts = useDailyCounts(state, daily !== undefined);

	const board = history.current;
	const cages = state.cages;
	const conflicts = useMemo(
		() => boardConflictsWithCages(board, cages),
		[board, cages],
	);
	const digitCounts = useMemo(() => {
		const counts = new Array<number>(10).fill(0);
		for (const value of effectiveGrid(board)) {
			counts[value] += 1;
		}
		return counts;
	}, [board]);

	// The latest history at event time: several inputs can land before React
	// re-renders, and each must build on the one before.
	const historyRef = useRef(history);
	historyRef.current = history;

	const progressOf = useCallback(
		(next: SudokuHistory, nextAutoCleanup: boolean) => ({
			...sudokuProgress(next.current, nextAutoCleanup),
			...counts.read(),
		}),
		[counts],
	);
	const save = useCallback(
		(next: SudokuHistory, nextAutoCleanup: boolean) =>
			scheduleSave(progressOf(next, nextAutoCleanup)),
		[scheduleSave, progressOf],
	);

	/** Moves to `next` and saves it; a solved board completes the session. */
	const commit = useCallback(
		(next: SudokuHistory, checkSolved: boolean) => {
			if (next === historyRef.current) {
				return;
			}
			historyRef.current = next;
			setHistory(next);
			save(next, autoCleanup);
			if (!checkSolved || !isBoardSolved(next.current, cages)) {
				return;
			}
			if (!daily) {
				finish(next.current.digits);
				return;
			}
			const solvedOn = localDailyDate();
			const { seconds, recorded } = finish(next.current.digits, {
				progress: progressOf(next, autoCleanup),
				solvedOn,
			});
			daily.onSolved({ seconds, solvedOn, ...counts.total() }, recorded);
		},
		[save, autoCleanup, cages, finish, daily, progressOf, counts],
	);

	const dispatch = useCallback(
		(action: SudokuAction) => {
			if (!isActive()) {
				return;
			}
			setHint(null);
			setNoHint(false);
			const next = applyAction(historyRef.current, action, { autoCleanup });
			counts.placed(historyRef.current.current, next.current);
			commit(next, true);
		},
		[isActive, commit, autoCleanup, counts],
	);

	const handleUndo = useCallback(() => {
		if (!isActive()) {
			return;
		}
		setNoHint(false);
		commit(undo(historyRef.current), false);
	}, [isActive, commit]);

	const handleRedo = useCallback(() => {
		if (!isActive()) {
			return;
		}
		setNoHint(false);
		commit(redo(historyRef.current), true);
	}, [isActive, commit]);

	const handleDigit = useCallback(
		(digit: number) => {
			if (selectedCell === null) {
				return;
			}
			if (mode === "digit") {
				dispatch({ type: "setDigit", cell: selectedCell, digit });
			} else if (mode === "corner") {
				dispatch({ type: "toggleCorner", cell: selectedCell, digit });
			} else if (mode === "center") {
				dispatch({ type: "toggleCenter", cell: selectedCell, digit });
			} else {
				dispatch({
					type: "setColor",
					cell: selectedCell,
					color: Math.min(digit, SUDOKU_COLORS.length),
				});
			}
		},
		[selectedCell, mode, dispatch],
	);

	/** A second tap on the selected cell, or Space: the next mode in the cycle. */
	const cycleMode = useCallback(() => {
		if (!isActive()) {
			return;
		}
		const next = nextTapMode(mode, inputSettings);
		if (next !== mode) {
			setMode(next);
			setModeAnnounced(true);
		}
	}, [isActive, mode, inputSettings]);

	// When the selected cell was last picked or switched mode, so a quick
	// double tap or double-click only does one of them.
	const selectedAtRef = useRef(0);
	const selectCell = useCallback(
		(cell: number) => {
			const { action, selection } = tapCell(
				{ cell: selectedCell, selectedAt: selectedAtRef.current },
				cell,
				Date.now(),
			);
			selectedAtRef.current = selection.selectedAt;
			if (action === "cycle") {
				cycleMode();
			} else if (action === "select") {
				setSelectedCell(cell);
			}
		},
		[selectedCell, cycleMode],
	);

	const changeInputSettings = useCallback((next: SudokuInputSettings) => {
		setInputSettings(next);
		saveSudokuInputSettings(next);
	}, []);

	/** Counts a hint on a daily, and saves the count without a move. */
	const hintShown = useCallback(() => {
		if (counts.hintShown()) {
			save(historyRef.current, autoCleanup);
		}
	}, [counts, save, autoCleanup]);

	const requestHint = useCallback(() => {
		if (!isActive() || hint) {
			return;
		}
		const grid = effectiveGrid(history.current);
		hintGrid.current = grid;
		setHintLevel(1);
		const found = findHint(grid, {
			givens: history.current.givens,
			history: hintHistory.current,
			cages,
			maxLevel: inputSettings.hintsUpTo,
		});
		setHint(found);
		setNoHint(!found);
		// One above the maximum shows nothing yet; "Show anyway" counts it.
		if (found && !found.aboveMaxLevel) {
			hintShown();
		}
	}, [isActive, hint, history, cages, inputSettings.hintsUpTo, hintShown]);

	// A changed maximum makes an open hint's offer or level stale.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs only when the maximum changes.
	useEffect(() => {
		setHint(null);
		setNoHint(false);
	}, [inputSettings.hintsUpTo]);

	useEffect(() => {
		if (hint && hintLevel === 3) {
			hintHistory.current = rememberHint(
				hintHistory.current,
				hintGrid.current,
				hint,
			);
		}
	}, [hint, hintLevel]);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const target = event.target as HTMLElement | null;
			if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) {
				return;
			}
			if (event.key >= "1" && event.key <= "9") {
				const digit = Number(event.key);
				if (selectedCell !== null && isActive()) {
					if (event.shiftKey) {
						dispatch({ type: "toggleCorner", cell: selectedCell, digit });
					} else if (event.ctrlKey || event.altKey) {
						event.preventDefault();
						dispatch({ type: "toggleCenter", cell: selectedCell, digit });
					} else {
						handleDigit(digit);
					}
				}
				return;
			}
			switch (event.key) {
				case "Backspace":
				case "Delete":
					if (selectedCell !== null) {
						dispatch({ type: "erase", cell: selectedCell });
					}
					break;
				case "ArrowUp":
				case "ArrowDown":
				case "ArrowLeft":
				case "ArrowRight": {
					event.preventDefault();
					setSelectedCell((current) => {
						const base = current ?? 0;
						if (current === null) {
							return 0;
						}
						if (event.key === "ArrowUp") {
							return base >= 9 ? base - 9 : base;
						}
						if (event.key === "ArrowDown") {
							return base < 72 ? base + 9 : base;
						}
						if (event.key === "ArrowLeft") {
							return base % 9 > 0 ? base - 1 : base;
						}
						return base % 9 < 8 ? base + 1 : base;
					});
					break;
				}
				case "z":
					if (event.ctrlKey || event.metaKey) {
						event.preventDefault();
						handleUndo();
					}
					break;
				case "y":
					if (event.ctrlKey || event.metaKey) {
						event.preventDefault();
						handleRedo();
					}
					break;
				case " ":
					// Space on the settings panel's summary opens it instead.
					if (target?.tagName === "SUMMARY") {
						break;
					}
					event.preventDefault();
					cycleMode();
					break;
				case "Escape":
					setSelectedCell(null);
					break;
				default:
					break;
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [
		selectedCell,
		isActive,
		dispatch,
		handleDigit,
		handleUndo,
		handleRedo,
		cycleMode,
	]);

	const highlights = useMemo(
		() => hintHighlights(hint, hintLevel),
		[hint, hintLevel],
	);

	const saveTitle = useCallback(() => {
		setEditingTitle(false);
		const next = titleDraft.trim();
		if (!next || next === title) {
			setTitleDraft(title);
			return;
		}
		bestEffort(
			rename({ ...puzzleWrite(sessionId), title: next }),
			"sudoku:rename",
		);
		renameLocalSudokuSession(sessionId, next);
	}, [titleDraft, title, rename, sessionId]);

	return (
		<div className="flex flex-col items-center gap-4 lg:flex-row lg:items-start lg:justify-center lg:gap-6">
			{/* Board column: title bar + board. On large/landscape viewports this
			    sits beside the controls column so the keypad stays above the fold. */}
			<div className="flex w-full max-w-[min(94vw,600px)] flex-col items-center gap-4 lg:w-[min(70vh,600px)]">
				<PuzzleHeader
					title={
						editingTitle ? (
							<input
								ref={(element) => element?.focus()}
								value={titleDraft}
								onChange={(event) => setTitleDraft(event.target.value)}
								onBlur={saveTitle}
								onKeyDown={(event) => {
									if (event.key === "Enter") {
										saveTitle();
									}
									if (event.key === "Escape") {
										setTitleDraft(title);
										setEditingTitle(false);
									}
								}}
								className="club-field w-full rounded-md px-2 py-1 text-sm"
								maxLength={MAX_TITLE_LENGTH}
							/>
						) : (
							<button
								type="button"
								onClick={() => setEditingTitle(true)}
								title={sudoku.game.renameTooltip}
								className="truncate text-left text-lg font-bold text-white hover:text-sky-300"
							>
								{titleDraft}
							</button>
						)
					}
					details={
						<>
							{state.difficulty
								? sudoku.difficulty[state.difficulty]
								: sudoku.game.importedFallback}
							{state.variant === "killer" ? ` · ${sudoku.variant.killer}` : ""}
							{state.source === "scan" ? ` · ${sudoku.game.scannedLabel}` : ""}
						</>
					}
					status={status}
					elapsedLabel={elapsedLabel}
					onTogglePause={togglePause}
				/>

				{status === "completed" ? (
					<CompletedBanner elapsedLabel={elapsedLabel} />
				) : null}

				<div className="relative w-full">
					<SudokuBoard
						board={board}
						selectedCell={selectedCell}
						onSelectCell={selectCell}
						conflicts={conflicts}
						hintCells={highlights?.cells}
						hintLines={highlights?.lines}
						hintTones={highlights?.tones}
						hidden={status === "paused"}
						cages={cages}
						mode={mode}
						cornerLayout={inputSettings.cornerLayout}
					/>
					{status === "paused" ? <PauseOverlay onResume={togglePause} /> : null}
				</div>
			</div>

			{/* Controls column: hint, keypad, options, keyboard help. */}
			<div className="flex w-full max-w-[min(94vw,600px)] flex-col items-center gap-4 lg:w-[360px] lg:max-w-[360px]">
				{/* Always in the DOM, so screen readers hear each new hint. Empty, it
				    stands outside the column's flex flow and adds no gap. */}
				<div
					aria-live="polite"
					className={hint || noHint ? "w-full" : "absolute"}
				>
					{hint || noHint ? (
						<div className="w-full rounded-lg border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
							<div className="flex items-center justify-between gap-2">
								<div className="flex flex-wrap items-center gap-2">
									<p className="font-bold">
										{hint && hintLevel >= 2 && !hint.aboveMaxLevel
											? describeHint(hint, hintLevel, sudoku.hints).title
											: sudoku.game.hintFallbackTitle}
									</p>
									{hint &&
									inputSettings.showHintLevel &&
									hint.technique !== "mistake" ? (
										<span className="rounded-full border border-amber-300/60 px-2 text-xs font-bold leading-5 text-amber-300">
											{sudoku.inputSettings.hintLevels[hint.level]}
										</span>
									) : null}
								</div>
								<button
									type="button"
									onClick={() => {
										setHint(null);
										setNoHint(false);
									}}
									className="text-xs text-amber-200/80 hover:text-white"
								>
									{sudoku.game.dismissHint}
								</button>
							</div>
							<p className="mt-1">
								{!hint
									? sudoku.game.noHint
									: hint.aboveMaxLevel
										? fmt(sudoku.game.hintAboveMax, {
												needed: sudoku.game.hintNeeds[hint.level],
												max: sudoku.game.hintMax[inputSettings.hintsUpTo],
											})
										: describeHint(hint, hintLevel, sudoku.hints).text}
							</p>
							{hint?.aboveMaxLevel ? (
								<button
									type="button"
									onClick={() => {
										setHint({ ...hint, aboveMaxLevel: undefined });
										hintShown();
									}}
									className="mt-2 rounded-md border border-amber-300/50 px-2 py-1 text-xs font-semibold hover:bg-amber-400/20"
								>
									{sudoku.game.showHintAnyway}
								</button>
							) : hint && hintLevel < 3 ? (
								<button
									type="button"
									onClick={() =>
										setHintLevel((level) =>
											level < 3 ? ((level + 1) as 2 | 3) : level,
										)
									}
									className="mt-2 rounded-md border border-amber-300/50 px-2 py-1 text-xs font-semibold hover:bg-amber-400/20"
								>
									{sudoku.game.tellMeMore}
								</button>
							) : null}
						</div>
					) : null}
				</div>

				<p className="sr-only" aria-live="polite">
					{modeAnnounced
						? fmt(sudoku.keypad.modeAnnouncement, {
								mode: sudoku.keypad.modes[mode],
							})
						: ""}
				</p>
				<SudokuKeypad
					mode={mode}
					onModeChange={(next) => {
						setMode(next);
						setModeAnnounced(false);
					}}
					onDigit={handleDigit}
					onColor={(color) =>
						selectedCell !== null &&
						dispatch({ type: "setColor", cell: selectedCell, color })
					}
					onErase={() =>
						selectedCell !== null &&
						dispatch({ type: "erase", cell: selectedCell })
					}
					onUndo={handleUndo}
					onRedo={handleRedo}
					onHint={requestHint}
					canUndo={canUndo(history)}
					canRedo={canRedo(history)}
					digitCounts={digitCounts}
					disabled={status !== "active"}
				/>

				<div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
					<label className="inline-flex cursor-pointer items-center gap-2">
						<input
							type="checkbox"
							checked={autoCleanup}
							onChange={(event) => {
								setAutoCleanup(event.target.checked);
								save(history, event.target.checked);
							}}
							className="accent-sky-400"
						/>
						{sudoku.game.autoCleanupLabel}
					</label>
					<button
						type="button"
						onClick={() => {
							if (window.confirm(sudoku.game.restartConfirm)) {
								dispatch({ type: "restart" });
							}
						}}
						className="inline-flex items-center gap-1 rounded-md club-btn-outline px-2 py-1 font-semibold text-slate-300 hover:bg-slate-800"
					>
						<RotateCcw className="h-3.5 w-3.5" />{" "}
						{messages.common.gameShell.restart}
					</button>
				</div>
				<SudokuInputSettingsPanel
					settings={inputSettings}
					onChange={changeInputSettings}
				/>
				<p className="text-center text-xs text-slate-500">
					{sudoku.game.keyboardHelp}
				</p>
			</div>
		</div>
	);
}
