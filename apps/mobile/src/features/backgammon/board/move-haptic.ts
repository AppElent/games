/**
 * The one haptic a committed move gets, by tap or by drop: a hit beats a plain
 * move. The last checker off gets none here: the game-won cue buzzes for it.
 */
import {
	applyBackgammonPlan,
	type BackgammonMovePlan,
	type BackgammonTurnState,
	blotsHitBy,
	getBackgammonWinner,
} from "@arcadeclub/core/backgammon";
import type { haptics } from "../../../feedback/haptics";

export function moveHaptic(
	state: BackgammonTurnState,
	plan: BackgammonMovePlan,
): keyof typeof haptics | null {
	if (getBackgammonWinner(applyBackgammonPlan(state, plan).off)) {
		return null;
	}
	return blotsHitBy(state, plan).length > 0 ? "checkerHit" : "moveMade";
}
