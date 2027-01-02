/**
 * Backgammon sentences built from game state, shared by the web board and
 * the phone so both say the same thing.
 */
import {
	type BackgammonColor,
	type BackgammonDropOutcome,
	type BackgammonTurnState,
	remainingBackgammonDice,
} from "./backgammon";
import type { BackgammonOutcome } from "./backgammon-cube";
import type { Messages } from "./i18n/en";
import { fmt, plural } from "./i18n/format";

type BoardCopy = Pick<
	Messages["games"]["backgammon"]["board"],
	"moveRejectedReach" | "moveRejectedBlocked" | "diceAnd"
>;

/** "5", "5 and 3", "4, 4 and 4". */
export function joinDice(dice: number[], and: string) {
	if (dice.length < 2) return dice.join("");
	return `${dice.slice(0, -1).join(", ")} ${and} ${dice[dice.length - 1]}`;
}

/** Why a dropped checker went back: the status line's rejection sentence. */
export function dropRejectionMessage(
	board: BoardCopy,
	outcome: Extract<BackgammonDropOutcome, { kind: "reject" }>,
	state: Pick<BackgammonTurnState, "dice" | "used">,
) {
	if (outcome.reason === "blocked") {
		return fmt(board.moveRejectedBlocked, { number: outcome.point });
	}
	return fmt(board.moveRejectedReach, {
		dice: joinDice(remainingBackgammonDice(state), board.diceAnd),
	});
}

type CubeCopy = Pick<
	Messages["games"]["backgammon"]["cube"],
	"points" | "result"
>;

/**
 * The final points and why, the same sentence on both players' screens:
 * "Black wins 4 points with a gammon." `names` says each side's name.
 */
export function cubeResultMessage(
	locale: string,
	copy: CubeCopy,
	outcome: BackgammonOutcome,
	names: Record<BackgammonColor, string>,
) {
	const loser = outcome.winner === "white" ? "black" : "white";
	return fmt(copy.result[outcome.reason], {
		winner: names[outcome.winner],
		loser: names[loser],
		points: plural(locale, outcome.points, copy.points),
	});
}
