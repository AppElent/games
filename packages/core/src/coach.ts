/**
 * The first-game coach: up to three tips in a player's first game of Pesten
 * or Yatzy (with friends or the computer) or of Backgammon against the
 * computer, each shown when its situation first comes up. A tip shows once;
 * "Skip tips" turns off the rest and "Show tips again" (in the rules sheet)
 * brings them all back for the next game.
 *
 * What the coach remembers is per device (`CoachMemory`); each app stores it
 * in its local store. A game is told apart by a key the screen gives it (a
 * table id, a local match's start), and a screen says when that game ends
 * (`endCoachGame`), so a rematch at the same table is a second game: the tips
 * stay with the first game the coach saw, even one restarted before any tip.
 *
 * A signed-in player whose account has finished a game of that kind
 * (`coachGameOf`) is not new to it: no tips, unless they asked for them with
 * "Show tips again".
 */
import { type BackgammonTurnState, canBearOff } from "./backgammon";
import type { SheddingView } from "./cards/shedding";
import type { ScoresheetView } from "./dice/scoresheet";

export const COACH_TIPS = {
	pesten: ["drawCard", "lastCard", "playCard"],
	yatzy: ["scoreBox", "upperBonus", "keepDice"],
	backgammon: ["onBar", "bearOff", "firstRoll"],
} as const;

export type CoachGame = keyof typeof COACH_TIPS;

/** Every game the coach covers, as a list (the keys of `COACH_TIPS`). */
export const COACH_GAMES = [
	"pesten",
	"yatzy",
	"backgammon",
] as const satisfies readonly CoachGame[];
export type CoachTip<G extends CoachGame = CoachGame> =
	(typeof COACH_TIPS)[G][number];

export type CoachProgress = {
	/** The game the tips belong to: the first one the coach saw. */
	game: string | null;
	seen: string[];
	skipped: boolean;
	/** The first game has ended: no more tips. */
	over: boolean;
	/** "Show tips again" was chosen: tips show even to a player who has finished this game before. */
	again?: true;
};

export type CoachMemory = Partial<Record<CoachGame, CoachProgress>>;

const FRESH: CoachProgress = {
	game: null,
	seen: [],
	skipped: false,
	over: false,
};

export function coachProgress(memory: CoachMemory, game: CoachGame) {
	return memory[game] ?? FRESH;
}

/**
 * The coached game a finished session was, if any: Backgammon by its game
 * type, Pesten and Yatzy by the table game (`tableGameId`) of a card or dice
 * session.
 */
export function coachGameOf(
	gameType: string,
	tableGameId: string | null,
): CoachGame | null {
	if (gameType === "backgammon") return "backgammon";
	if (gameType === "card-games" && tableGameId === "pesten") return "pesten";
	if (gameType === "dice-games" && tableGameId === "yatzy") return "yatzy";
	return null;
}

/**
 * The tip on show after this render, as long as this is the first game and
 * tips are not skipped: the first unseen tip whose situation holds when it
 * comes before the one already showing in `situations` (which lists them in
 * the order they count), else the one showing while its situation lasts,
 * else that first unseen tip. So a tip that matters more takes over at once,
 * rather than its moment passing behind one already on show. The first game
 * the coach sees is the first game, whether or not a tip has shown in it
 * yet: a game left or restarted before its first tip still uses it up. `progress`
 * records that game and each newly shown tip, so a tip never shows again.
 * A player who has `finished` this kind of game on their account gets no
 * tips and leaves `progress` as it is, unless "Show tips again" was chosen.
 */
export function coachStep<T extends string>(
	progress: CoachProgress,
	gameKey: string,
	situations: readonly T[],
	showing: T | null,
	finished = false,
): { showing: T | null; progress: CoachProgress } {
	if (
		(finished && !progress.again) ||
		progress.skipped ||
		progress.over ||
		(progress.game !== null && progress.game !== gameKey)
	) {
		return { showing: null, progress };
	}
	const claimed =
		progress.game === null ? { ...progress, game: gameKey } : progress;
	const next = situations.find((tip) => !claimed.seen.includes(tip)) ?? null;
	const held = showing === null ? -1 : situations.indexOf(showing);
	if (held >= 0 && (next === null || held < situations.indexOf(next))) {
		return { showing, progress: claimed };
	}
	if (next === null) return { showing: null, progress: claimed };
	return {
		showing: next,
		progress: { ...claimed, seen: [...claimed.seen, next] },
	};
}

/** The game `gameKey` has ended; if the tips showed in it, the coach is done. */
export function endCoachGame(
	progress: CoachProgress,
	gameKey: string,
): CoachProgress {
	return progress.game === gameKey && !progress.over
		? { ...progress, over: true }
		: progress;
}

/** "Skip tips": no tip shows again until "Show tips again". */
export function skipCoach(progress: CoachProgress): CoachProgress {
	return { ...progress, skipped: true };
}

/**
 * "Show tips again": every tip, from the game being played on, even for a
 * player who has finished this game before.
 */
export function resetCoach(memory: CoachMemory, game: CoachGame): CoachMemory {
	return { ...memory, [game]: { ...FRESH, again: true } };
}

/** Reads stored memory; anything unreadable is a device that has seen no tips. */
export function parseCoachMemory(value: unknown): CoachMemory {
	if (typeof value !== "object" || value === null) return {};
	const memory: CoachMemory = {};
	for (const game of Object.keys(COACH_TIPS) as CoachGame[]) {
		const progress = (value as Record<string, unknown>)[game] as
			| CoachProgress
			| undefined;
		if (
			progress &&
			(progress.game === null || typeof progress.game === "string") &&
			Array.isArray(progress.seen) &&
			progress.seen.every((tip) => typeof tip === "string") &&
			typeof progress.skipped === "boolean"
		) {
			memory[game] = {
				game: progress.game,
				seen: progress.seen,
				skipped: progress.skipped,
				over: progress.over === true,
				...(progress.again === true ? { again: true as const } : {}),
			};
		}
	}
	return memory;
}

/** Pesten tips whose situation holds for the seat viewing, in the order they count. */
export function pestenSituations(
	view: SheddingView,
	seat: number,
	lastCardPenalty: number | null,
): Array<CoachTip<"pesten">> {
	if (view.phase !== "playing" || view.turn !== seat) return [];
	const tips: Array<CoachTip<"pesten">> = [];
	if (view.legal.length === 0 && view.canDraw) tips.push("drawCard");
	if (
		lastCardPenalty !== null &&
		view.hand.length === 2 &&
		view.legal.length > 0
	) {
		tips.push("lastCard");
	}
	if (view.legal.length > 0) tips.push("playCard");
	return tips;
}

/** Yatzy tips whose situation holds for the seat viewing. */
export function yatzySituations(
	view: ScoresheetView,
	seat: number,
): Array<CoachTip<"yatzy">> {
	if (view.phase !== "playing" || view.turn !== seat || view.rollsUsed === 0) {
		return [];
	}
	const tips: Array<CoachTip<"yatzy">> = [];
	if (view.rollsUsed >= view.rollsPerTurn) tips.push("scoreBox");
	const scores = view.sheets[seat]?.scores ?? {};
	if (
		view.sheet.some(
			(entry) => entry.section === "upper" && scores[entry.id] !== undefined,
		)
	) {
		tips.push("upperBonus");
	}
	if (view.rollsUsed < view.rollsPerTurn) tips.push("keepDice");
	return tips;
}

/** Backgammon tips whose situation holds for the player's colour. */
export function backgammonSituations(
	state: BackgammonTurnState,
	player: BackgammonTurnState["activeColor"],
): Array<CoachTip<"backgammon">> {
	const unused = state.used.some((used) => !used);
	if (state.activeColor !== player || state.dice.length === 0 || !unused) {
		return [];
	}
	const tips: Array<CoachTip<"backgammon">> = [];
	if (state.bar[player] > 0) tips.push("onBar");
	if (canBearOff(state.points, state.bar, player)) tips.push("bearOff");
	tips.push("firstRoll");
	return tips;
}
