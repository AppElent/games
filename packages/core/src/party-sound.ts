/**
 * The `SoundState` and countdown of the party games (Beat the Clock, Music
 * Timeline) for a player's screen. Web and the phone both call these, so a
 * room sounds the same everywhere. The TV screen plays no sounds yet.
 */
import type { SoundState } from "./sound";

type ClockLike = {
	phase: string;
	winners: readonly number[];
	deadline?: number;
	paused: boolean;
	round?: number;
	turnNumber?: number;
	turn?: { describerId?: string; ticks: readonly boolean[] };
};

/** Who is looking at a Beat the Clock room: their team, and whether they describe now. */
export type ClockViewer = { myTeam: number | null; describing: boolean };

/**
 * A word guessed sounds for everyone in the room. A Beat the Clock round
 * only ends the game when a team reaches the target, so it has no round won.
 */
export function clockSoundState(
	state: ClockLike,
	viewer: ClockViewer,
): SoundState {
	const team = viewer.myTeam;
	return {
		myTurn: viewer.describing,
		guessed: state.turn?.ticks.filter(Boolean).length ?? 0,
		won:
			team === null
				? undefined
				: state.phase === "finished" && state.winners.includes(team),
	};
}

/**
 * Names the describing turn, so a pause, which moves the deadline, keeps the
 * countdown's place within the same turn.
 */
export function clockCountdownTurn(state: ClockLike): string {
	return `${state.round ?? 0}:${state.turnNumber ?? 0}:${state.turn?.describerId ?? ""}`;
}

/** When the describing clock runs out, or null while it is not running. */
export function clockCountdownEnd(state: ClockLike): number | null {
	return state.phase === "describing" && !state.paused && state.deadline
		? state.deadline
		: null;
}

type HitsterLike = {
	phase: string;
	turnOrder: readonly string[];
	activeIndex: number;
	turnTimerSeconds?: number;
	roundStartedAt?: number;
	winnerParticipantId?: string;
	coopResult?: "won" | "lost";
	lastRecap?: {
		roundNumber: number;
		activeParticipantId: string;
		placementCorrect: boolean;
		stealResults: readonly { participantId: string; correct: boolean }[];
	};
};

/**
 * A Music Timeline room for one participant: the player who placed a card
 * right (or stole it right) hears it. A viewer outside the turn order hears
 * nothing of their own, not even a co-op win.
 */
export function hitsterSoundState(
	state: HitsterLike,
	me: string | null | undefined,
): SoundState {
	if (!me || !state.turnOrder.includes(me)) return {};
	const recap = state.lastRecap;
	const placedRight =
		recap !== undefined &&
		((recap.activeParticipantId === me && recap.placementCorrect) ||
			recap.stealResults.some(
				(steal) => steal.participantId === me && steal.correct,
			));
	return {
		myTurn:
			state.phase === "nowPlaying" && state.turnOrder[state.activeIndex] === me,
		placed: placedRight ? recap.roundNumber : 0,
		won:
			state.phase === "finished" &&
			(state.winnerParticipantId === me || state.coopResult === "won"),
	};
}

/** When the turn timer runs out, or null without one. */
export function hitsterCountdownEnd(state: HitsterLike): number | null {
	return state.phase === "nowPlaying" &&
		state.turnTimerSeconds &&
		state.roundStartedAt
		? state.roundStartedAt + state.turnTimerSeconds * 1000
		: null;
}
