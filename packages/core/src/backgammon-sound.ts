/**
 * Backgammon's `SoundState` (APP-1237): a roll, the player's turn and their
 * win, for an online match and for one on this device.
 */
import { BACKGAMMON_COLORS, getBackgammonWinner } from "./backgammon";
import type { LocalMatch } from "./backgammon-local";
import { type DuelTurnState, duelSoundState } from "./duel";
import type { SoundState } from "./sound";

type OnlineState<Id extends string> = DuelTurnState<"white" | "black", Id> & {
	winnerParticipantId?: Id;
};

/** An online match: each `roll` row is a roll anyone at the table hears. */
export function onlineBackgammonSoundState<Id extends string>(
	state: OnlineState<Id>,
	moves: readonly { moveType: string }[],
	participantId: NoInfer<Id> | null | undefined,
): SoundState {
	const rolls = moves.filter((move) => move.moveType === "roll").length;
	return duelSoundState(BACKGAMMON_COLORS, state, participantId, { rolls });
}

/**
 * A match on this device. Against the computer the player's turn and win
 * sound; passing the phone, every win does.
 */
export function localBackgammonSoundState(match: LocalMatch): SoundState {
	const rolls = match.rolls ?? 0;
	const winner = getBackgammonWinner(match.state.off);
	const computer = match.computer?.color;
	if (!computer) return { rolls, won: winner !== null };
	return {
		rolls,
		myTurn: winner === null && match.state.activeColor !== computer,
		won: winner !== null && winner !== computer,
	};
}
