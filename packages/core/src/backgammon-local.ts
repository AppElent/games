/**
 * Backgammon on one device, as pure transitions, plus the saved form of a
 * match: pass-and-play, or against the computer (`computer` set). Each app
 * only adds where the save is stored.
 *
 * Dice are rolled by the caller and handed in with the actions that may need
 * them, so a transition is deterministic (React may run an updater twice). Only
 * moves enter the undo history; rolling and ending a turn do not. Against the
 * computer, only the player's own moves in the current turn can be undone.
 */
import {
	applyBackgammonPlan,
	BACKGAMMON_COLORS,
	type BackgammonColor,
	type BackgammonMovePlan,
	type BackgammonStep,
	type BackgammonTurnState,
	canEndBackgammonTurn,
	createInitialBackgammonState,
	getBackgammonWinner,
	isTurnSpent,
	planBackgammonMove,
	rollBackgammonDice,
	withBackgammonDice,
} from "./backgammon";
import { chooseBackgammonTurn } from "./backgammon-bot";
import { type BotStrength, isBotStrength } from "./bot-strength";
import { opponent } from "./duel";
import type { Rng } from "./random";

export type BackgammonOptions = {
	showNumbers: boolean;
	autoRoll: boolean;
	autoSwitchTurn: boolean;
	autoCombine: boolean;
};

export const DEFAULT_BACKGAMMON_OPTIONS: BackgammonOptions = {
	showNumbers: true,
	autoRoll: false,
	autoSwitchTurn: true,
	autoCombine: true,
};

/** The server rolls when the player asks, so online games never auto-roll. */
export type OnlineOptions = Omit<BackgammonOptions, "autoRoll">;

const { autoRoll: _autoRoll, ...onlineDefaults } = DEFAULT_BACKGAMMON_OPTIONS;
export const DEFAULT_ONLINE_OPTIONS: OnlineOptions = onlineDefaults;

/** The options menu's toggles per mode, in the order of each mode's defaults. */
export const LOCAL_OPTION_KEYS = Object.keys(
	DEFAULT_BACKGAMMON_OPTIONS,
) as readonly (keyof BackgammonOptions)[];
export const ONLINE_OPTION_KEYS = Object.keys(
	DEFAULT_ONLINE_OPTIONS,
) as readonly (keyof OnlineOptions)[];

const HISTORY_LIMIT = 60;

/** The side the computer plays and how well; the player has the other side. */
export type BackgammonComputer = {
	color: BackgammonColor;
	strength: BotStrength;
};

/** The player takes White, which opens and sits at the bottom of the board. */
export const COMPUTER_COLOR: BackgammonColor = "black";

export type LocalMatch = {
	state: BackgammonTurnState;
	history: BackgammonTurnState[];
	future: BackgammonTurnState[];
	options: BackgammonOptions;
	updatedAt: number;
	/** When this match began; tells one game from the next (saves from before it have none). */
	startedAt?: number;
	/** Set when the computer plays one side. */
	computer?: BackgammonComputer;
	/** How often dice were rolled in this match: each roll sounds (APP-1237). Older saves have none. */
	rolls?: number;
};

export type LocalMatchAction =
	| { type: "roll"; dice: number[] }
	| { type: "move"; plan: BackgammonMovePlan; dice: number[] }
	| { type: "endTurn"; dice: number[] }
	| { type: "undo" }
	| { type: "redo" }
	| {
			type: "setOption";
			key: keyof BackgammonOptions;
			value: boolean;
			dice: number[];
	  };

export function newLocalMatch(
	now: number,
	options: BackgammonOptions = DEFAULT_BACKGAMMON_OPTIONS,
	computer?: BackgammonComputer,
): LocalMatch {
	return {
		state: createInitialBackgammonState(),
		history: [],
		future: [],
		options,
		updatedAt: now,
		startedAt: now,
		...(computer ? { computer } : {}),
	};
}

/**
 * A new match in place of `match`, keeping its options and computer. With
 * auto-roll on, White's opening roll is made at once: nobody else would roll
 * it, since the board hides the Roll button while auto-roll is on.
 */
export function restartLocalMatch(
	match: LocalMatch,
	now: number,
	dice: number[],
): LocalMatch {
	const next = newLocalMatch(now, match.options, match.computer);
	return match.options.autoRoll
		? { ...next, state: withBackgammonDice(next.state, dice) }
		: next;
}

const START_POINTS = JSON.stringify(createInitialBackgammonState().points);

/**
 * Whether a checker has moved. Against the computer each turn starts a new
 * undo history, so an empty history does not mean an untouched board.
 */
export function hasLocalMatchMoved(match: LocalMatch) {
	return (
		match.history.length > 0 ||
		JSON.stringify(match.state.points) !== START_POINTS
	);
}

/**
 * Whether the saved match is worth continuing: not won, and someone has
 * rolled or moved. Starting another match over it asks first.
 */
export function isLocalMatchInProgress(match: LocalMatch) {
	return (
		getBackgammonWinner(match.state.off) === null &&
		(hasLocalMatchMoved(match) || match.state.dice.length > 0)
	);
}

/** Whether the computer is to move: its turn in a match not yet won. */
export function isComputerTurn(match: LocalMatch) {
	return (
		match.computer !== undefined &&
		match.state.activeColor === match.computer.color &&
		getBackgammonWinner(match.state.off) === null
	);
}

/** Hands the turn over, rolling for the next player when asked to. */
function passTurn(
	state: BackgammonTurnState,
	options: BackgammonOptions,
	dice: number[],
): BackgammonTurnState {
	return withBackgammonDice(
		{ ...state, activeColor: opponent(BACKGAMMON_COLORS, state.activeColor) },
		options.autoRoll ? dice : [],
	);
}

export function reduceLocalMatch(
	match: LocalMatch,
	action: LocalMatchAction,
	now: number,
): LocalMatch {
	const { state, options, computer } = match;
	const finished = getBackgammonWinner(state.off) !== null;
	const touch = (next: Partial<LocalMatch>): LocalMatch => {
		const after = next.state ?? state;
		const rolled =
			action.type !== "undo" &&
			action.type !== "redo" &&
			after.dice.length > 0 &&
			(state.dice.length === 0 || after.activeColor !== state.activeColor);
		return {
			...match,
			...next,
			updatedAt: now,
			...(rolled ? { rolls: (match.rolls ?? 0) + 1 } : {}),
		};
	};
	// Against the computer a new turn starts a new undo history.
	const turnPassed = computer ? { history: [], future: [] } : {};
	switch (action.type) {
		case "roll":
			if (finished || state.dice.length > 0) return match;
			return touch({ state: withBackgammonDice(state, action.dice) });
		case "endTurn":
			if (finished || !canEndBackgammonTurn(state)) return match;
			return touch({
				state: passTurn(state, options, action.dice),
				...turnPassed,
			});
		case "move": {
			if (finished) return match;
			const moved = applyBackgammonPlan(state, action.plan);
			if (options.autoSwitchTurn && isTurnSpent(moved)) {
				return touch({
					state: passTurn(moved, options, action.dice),
					history: [...match.history, state].slice(-HISTORY_LIMIT),
					future: [],
					...turnPassed,
				});
			}
			return touch({
				state: moved,
				history: isComputerTurn(match)
					? match.history
					: [...match.history, state].slice(-HISTORY_LIMIT),
				future: [],
			});
		}
		case "undo": {
			const previous = match.history.at(-1);
			if (!previous || isComputerTurn(match)) return match;
			return touch({
				state: previous,
				history: match.history.slice(0, -1),
				future: [...match.future, state],
			});
		}
		case "redo": {
			const next = match.future.at(-1);
			if (!next || isComputerTurn(match)) return match;
			return touch({
				state: next,
				history: [...match.history, state],
				future: match.future.slice(0, -1),
			});
		}
		case "setOption": {
			// Turning auto-roll on mid-turn rolls for the waiting player.
			const rollNow =
				action.key === "autoRoll" &&
				action.value &&
				!finished &&
				state.dice.length === 0;
			return touch({
				options: { ...options, [action.key]: action.value },
				state: rollNow ? withBackgammonDice(state, action.dice) : state,
			});
		}
	}
}

function isCounters(value: unknown) {
	const counters = value as BackgammonTurnState["off"] | null | undefined;
	return (
		typeof counters?.white === "number" && typeof counters.black === "number"
	);
}

function isComputer(value: unknown): value is BackgammonComputer {
	const computer = value as BackgammonComputer | null;
	return (
		typeof computer === "object" &&
		computer !== null &&
		(BACKGAMMON_COLORS as readonly string[]).includes(computer.color) &&
		isBotStrength(computer.strength)
	);
}

/** A save the screens can read before any move: the whole turn, not just the board. */
function isLocalMatch(value: unknown): value is LocalMatch {
	const match = value as LocalMatch | null;
	if (typeof match !== "object" || match === null) return false;
	const { state } = match;
	return (
		Array.isArray(state?.points) &&
		state.points.length === 24 &&
		isCounters(state.bar) &&
		isCounters(state.off) &&
		(BACKGAMMON_COLORS as readonly string[]).includes(state.activeColor) &&
		Array.isArray(state.dice) &&
		Array.isArray(state.used) &&
		Array.isArray(match.history) &&
		Array.isArray(match.future) &&
		typeof match.updatedAt === "number" &&
		(match.startedAt === undefined || typeof match.startedAt === "number") &&
		(match.computer === undefined || isComputer(match.computer))
	);
}

/** Reads a saved match, or `null` when the text is not one. */
export function parseLocalMatch(raw: string): LocalMatch | null {
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!isLocalMatch(parsed)) return null;
		return {
			...parsed,
			options: { ...DEFAULT_BACKGAMMON_OPTIONS, ...parsed.options },
		};
	} catch {
		return null;
	}
}

function stillPlayable(state: BackgammonTurnState, step: BackgammonStep) {
	return (
		!state.used[step.dieIndex] &&
		state.dice[step.dieIndex] === step.die &&
		planBackgammonMove(state, step.from, step.to, false) !== null
	);
}

/**
 * The computer's next action, one at a time so each checker can be seen to
 * move: roll, the next step of its chosen turn, or end the turn. `queue` is
 * the rest of the turn it chose last time; it is kept while its next step is
 * still the one to play. Returns null when the computer is not to move.
 */
export function computerAction(
	match: LocalMatch,
	queue: readonly BackgammonStep[],
	random: Rng,
): { action: LocalMatchAction; queue: BackgammonStep[] } | null {
	if (!match.computer || !isComputerTurn(match)) return null;
	const { state } = match;
	const dice = rollBackgammonDice(random);
	if (state.dice.length === 0) {
		return { action: { type: "roll", dice }, queue: [] };
	}
	if (canEndBackgammonTurn(state)) {
		return { action: { type: "endTurn", dice }, queue: [] };
	}
	const [queued, ...rest] = queue;
	const steps =
		queued && stillPlayable(state, queued)
			? [queued, ...rest]
			: (chooseBackgammonTurn(state, match.computer.strength, random)?.steps ??
				[]);
	const [step, ...later] = steps;
	if (!step) return { action: { type: "endTurn", dice }, queue: [] };
	return {
		action: { type: "move", plan: { steps: [step] }, dice },
		queue: later,
	};
}
