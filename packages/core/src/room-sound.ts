/**
 * The `SoundState` of the turn-based party rooms (APP-1237): Bluff Dice and
 * Signal Words. A viewer without a seat gets only what everyone hears.
 */
import {
	isSignalClueGiver,
	type SignalCardRole,
	type SignalTeam,
	signalSeatTeam,
} from "./signal-words";
import type { SoundState } from "./sound";

/** Bluff Dice: each round deals fresh dice, which sounds as a roll. */
export function bluffDiceSoundState<Id extends string>(
	state: {
		phase: string;
		roundNumber: number;
		turnOrder: readonly Id[];
		activeIndex: number;
		winnerParticipantId?: Id;
	},
	me: NoInfer<Id> | null | undefined,
): SoundState {
	// A rematch deals round 1 again: reading 0 between games lets it rise.
	const rolls =
		state.phase === "lobby" || state.phase === "finished"
			? 0
			: state.roundNumber;
	if (!me || !state.turnOrder.includes(me)) return { rolls };
	return {
		rolls,
		myTurn:
			state.phase === "claim" && state.turnOrder[state.activeIndex] === me,
		won: state.phase === "finished" && state.winnerParticipantId === me,
	};
}

/** Signal Words: a word guessed is one of the viewer's team's cards turned. */
export function signalWordsSoundState(
	state: {
		phase: string;
		currentTeam: SignalTeam;
		revealed: readonly boolean[];
		revealedRoles: readonly (SignalCardRole | null | undefined)[];
		winnerTeam?: SignalTeam;
	},
	seat: string | undefined,
): SoundState {
	const team = signalSeatTeam(seat);
	if (!team) return {};
	const clueGiver = isSignalClueGiver(seat);
	const toMove =
		state.currentTeam === team &&
		(state.phase === "clue"
			? clueGiver
			: state.phase === "guess" && !clueGiver);
	return {
		guessed: state.revealed.filter(
			(shown, index) => shown && state.revealedRoles[index] === team,
		).length,
		myTurn: toMove,
		won: state.phase === "finished" && state.winnerTeam === team,
	};
}
