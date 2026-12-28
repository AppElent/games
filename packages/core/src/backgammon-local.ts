/**
 * Backgammon on one device, as pure transitions, plus the saved form of a
 * match: pass-and-play, or against the computer (`computer` set). Each app
 * only adds where the save is stored.
 *
 * Dice are rolled by the caller and handed in with the actions that may need
 * them, so a transition is deterministic (React may run an updater twice). Only
 * moves enter the undo history; rolling and ending a turn do not. Against the
 * computer, only the player's own moves in the current turn can be undone.
 * Offering a double clears the history: the stake is settled, not undone.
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
	isTurnSpent,
	planBackgammonMove,
	rollBackgammonDice,
	withBackgammonDice,
} from "./backgammon";
import { chooseBackgammonTurn } from "./backgammon-bot";
import {
	answerDouble,
	type BackgammonCube,
	type BackgammonOutcome,
	backgammonActor,
	backgammonOutcome,
	canOfferDouble,
	computerTakes,
	computerWantsToDouble,
	isDoublePending,
	MAX_CUBE_VALUE,
	newBackgammonCube,
	offerDouble,
} from "./backgammon-cube";
import { type BotStrength, isBotStrength } from "./bot-strength";
import { opponent } from "./duel";
import type { Rng } from "./random";

export type BackgammonOptions = {
	showNumbers: boolean;
	autoRoll: boolean;
	autoSwitchTurn: boolean;
	autoCombine: boolean;
	/** Play with the doubling cube; off keeps the game as it always was. */
	doublingCube: boolean;
};

export const DEFAULT_BACKGAMMON_OPTIONS: BackgammonOptions = {
	showNumbers: true,
	autoRoll: false,
	autoSwitchTurn: true,
	autoCombine: true,
	doublingCube: false,
};

/**
 * The server rolls when the player asks, so online games never auto-roll, and
 * the cube is chosen when the challenge is created, not by each player.
 */
export type OnlineOptions = Omit<
	BackgammonOptions,
	"autoRoll" | "doublingCube"
>;

const {
	autoRoll: _autoRoll,
	doublingCube: _doublingCube,
	...onlineDefaults
} = DEFAULT_BACKGAMMON_OPTIONS;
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
	/** Set while the game is played with the doubling cube. */
	cube?: BackgammonCube;
};

export type LocalMatchAction =
	| { type: "roll"; dice: number[] }
	| { type: "move"; plan: BackgammonMovePlan; dice: number[] }
	| { type: "endTurn"; dice: number[] }
	| { type: "double" }
	| { type: "take"; dice: number[] }
	| { type: "pass" }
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
		...(options.doublingCube ? { cube: newBackgammonCube() } : {}),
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

/** How the game ended, or null while it goes on: all 15 borne off, or a double passed. */
export function localMatchOutcome(match: LocalMatch): BackgammonOutcome | null {
	return backgammonOutcome(match.state, match.cube);
}

/** The winning side, or null while the game goes on. */
export function localMatchWinner(match: LocalMatch): BackgammonColor | null {
	return localMatchOutcome(match)?.winner ?? null;
}

/**
 * Whether the saved match is worth continuing: not won, and someone has
 * rolled or moved. Starting another match over it asks first.
 */
export function isLocalMatchInProgress(match: LocalMatch) {
	return (
		localMatchWinner(match) === null &&
		(hasLocalMatchMoved(match) || match.state.dice.length > 0)
	);
}

/** Who acts now: the side answering a double, or the side to move. */
export function localMatchActor(match: LocalMatch) {
	return backgammonActor(match.state, match.cube);
}

/** Whether the computer is to act: its turn, or its answer to a double, in a match not yet won. */
export function isComputerTurn(match: LocalMatch) {
	return (
		match.computer !== undefined &&
		localMatchActor(match) === match.computer.color &&
		localMatchWinner(match) === null
	);
}

/** Whether the player to move may offer a double now. */
export function canDoubleLocal(match: LocalMatch) {
	return canOfferDouble(
		match.state,
		match.cube,
		match.state.activeColor,
		hasLocalMatchMoved(match),
	);
}

/**
 * Whether the Roll button is the player's to press: before rolling, with no
 * double waiting.
 */
export function canRollLocal(match: LocalMatch) {
	return (
		localMatchWinner(match) === null &&
		!isDoublePending(match.cube) &&
		// Not limited to auto-roll off: a turn without dice can always be rolled by hand,
		// so no option change, undo or redo can leave a turn nobody can roll.
		match.state.dice.length === 0
	);
}

/** Whether `color` may turn the cube at the start of a turn of an opened game. */
function mayDoubleAtTurnStart(
	cube: BackgammonCube | undefined,
	color: BackgammonColor,
) {
	return Boolean(
		cube &&
			cube.value < MAX_CUBE_VALUE &&
			(!cube.owner || cube.owner === color),
	);
}

/**
 * Hands the turn over, rolling for the next player when asked to, unless they
 * may double first: a double is offered before the roll.
 */
function passTurn(
	state: BackgammonTurnState,
	options: BackgammonOptions,
	cube: BackgammonCube | undefined,
	dice: number[],
): BackgammonTurnState {
	const next = opponent(BACKGAMMON_COLORS, state.activeColor);
	const roll = options.autoRoll && !mayDoubleAtTurnStart(cube, next);
	return withBackgammonDice({ ...state, activeColor: next }, roll ? dice : []);
}

/** A cube nobody has turned or offered yet: switching the cube off loses nothing. */
function isCubeUntouched(cube: BackgammonCube) {
	return cube.value === 1 && !cube.owner && !cube.offeredBy && !cube.passedBy;
}

/** Whether the Doubling cube switch may change: not once the cube is in play. */
export function canToggleCube(match: LocalMatch) {
	return !match.cube || isCubeUntouched(match.cube);
}

export function reduceLocalMatch(
	match: LocalMatch,
	action: LocalMatchAction,
	now: number,
): LocalMatch {
	const { state, options, computer, cube } = match;
	const finished = localMatchWinner(match) !== null;
	const pending = isDoublePending(cube);
	const touch = (next: Partial<LocalMatch>): LocalMatch => ({
		...match,
		...next,
		updatedAt: now,
	});
	// Against the computer a new turn starts a new undo history.
	const turnPassed = computer ? { history: [], future: [] } : {};
	switch (action.type) {
		case "roll":
			if (finished || pending || state.dice.length > 0) return match;
			return touch({ state: withBackgammonDice(state, action.dice) });
		case "endTurn":
			if (finished || pending || !canEndBackgammonTurn(state)) return match;
			return touch({
				state: passTurn(state, options, cube, action.dice),
				...turnPassed,
			});
		case "double":
			if (!canDoubleLocal(match)) return match;
			return touch({
				cube: offerDouble(state, cube, state.activeColor, true),
				history: [],
				future: [],
			});
		case "take":
		case "pass": {
			if (finished || !cube?.offeredBy) return match;
			const take = action.type === "take";
			const answered = answerDouble(cube, localMatchActor(match), take);
			// The doubler still has to roll; auto-roll does it now.
			const rollNow = take && options.autoRoll;
			return touch({
				cube: answered,
				state: rollNow ? withBackgammonDice(state, action.dice) : state,
			});
		}
		case "move": {
			if (finished || pending) return match;
			const moved = applyBackgammonPlan(state, action.plan);
			if (options.autoSwitchTurn && isTurnSpent(moved)) {
				return touch({
					state: passTurn(moved, options, cube, action.dice),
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
			if (action.key === "doublingCube") {
				if (!canToggleCube(match) || finished) return match;
				const { cube: _cube, ...rest } = match;
				const toggled: LocalMatch = {
					...rest,
					options: { ...options, doublingCube: action.value },
					...(action.value ? { cube: cube ?? newBackgammonCube() } : {}),
					updatedAt: now,
				};
				// Auto-roll held the roll back so the player could double; with the cube gone, roll now.
				const rollNow =
					!action.value &&
					options.autoRoll &&
					state.dice.length === 0 &&
					canDoubleLocal(match);
				return rollNow
					? { ...toggled, state: withBackgammonDice(state, action.dice) }
					: toggled;
			}
			const next = {
				...match,
				options: { ...options, [action.key]: action.value },
			};
			// Turning auto-roll on mid-turn rolls for the waiting player, unless they may double first.
			const rollNow =
				action.key === "autoRoll" &&
				action.value &&
				!finished &&
				!pending &&
				state.dice.length === 0 &&
				!canDoubleLocal(next);
			return touch({
				options: next.options,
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

function isColor(value: unknown) {
	return (BACKGAMMON_COLORS as readonly unknown[]).includes(value);
}

function isCube(value: unknown): value is BackgammonCube {
	const cube = value as BackgammonCube | null;
	return (
		typeof cube === "object" &&
		cube !== null &&
		typeof cube.value === "number" &&
		[cube.owner, cube.offeredBy, cube.passedBy].every(
			(color) => color === undefined || isColor(color),
		)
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
		(match.computer === undefined || isComputer(match.computer)) &&
		(match.cube === undefined || isCube(match.cube))
	);
}

/** Reads a saved match, or `null` when the text is not one. */
export function parseLocalMatch(raw: string): LocalMatch | null {
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!isLocalMatch(parsed)) return null;
		return {
			...parsed,
			// A save from before the cube has no switch for it: the cube stays off.
			options: {
				...DEFAULT_BACKGAMMON_OPTIONS,
				...parsed.options,
				doublingCube: parsed.cube !== undefined,
			},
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
	const { state, cube } = match;
	const { color } = match.computer;
	const dice = rollBackgammonDice(random);
	if (cube?.offeredBy) {
		const take = computerTakes(state, color);
		return {
			action: take ? { type: "take", dice } : { type: "pass" },
			queue: [],
		};
	}
	if (state.dice.length === 0) {
		if (
			cube &&
			canDoubleLocal(match) &&
			computerWantsToDouble(state, cube, color)
		) {
			return { action: { type: "double" }, queue: [] };
		}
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
