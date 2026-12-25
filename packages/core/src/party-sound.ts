/**
 * The `SoundState` and countdown of the party games (Beat the Clock, Music
 * Timeline), for a player's screen and for the room's TV screen. Web, the TV
 * and the phone all call these, so a room sounds the same everywhere.
 */
import type { SoundState } from "./sound";

type ClockLike = {
	phase: string;
	scores: readonly number[];
	winners: readonly number[];
	deadline?: number;
	paused: boolean;
	turn?: { ticks: readonly boolean[] };
};

/** Who is looking at a Beat the Clock room: a player's team, or the TV (null). */
export type ClockViewer = { myTeam: number | null; describing: boolean } | null;

function sum(values: readonly number[]) {
	return values.reduce((total, value) => total + value, 0);
}

export function clockSoundState(
	state: ClockLike,
	viewer: ClockViewer,
): SoundState {
	const team = viewer?.myTeam ?? null;
	return {
		myTurn: viewer ? viewer.describing : undefined,
		guessed: state.turn?.ticks.filter(Boolean).length ?? 0,
		// A team wins a round when its turn scores; the TV hears every team's.
		roundsWon:
			viewer === null
				? sum(state.scores)
				: team === null
					? undefined
					: (state.scores[team] ?? 0),
		won:
			team === null
				? undefined
				: state.phase === "finished" && state.winners.includes(team),
	};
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
		cardWonByParticipantId?: string;
		cardWonByTeam?: boolean;
		stealResults: readonly { participantId: string; correct: boolean }[];
	};
};

/**
 * A Music Timeline room for one participant, or the TV (`me` null). The
 * player who placed the card right hears it on their phone; the TV hears a
 * card won by anyone as a round won.
 */
export function hitsterSoundState(
	state: HitsterLike,
	me: string | null,
): SoundState {
	const recap = state.lastRecap;
	if (me === null) {
		const won = recap?.cardWonByParticipantId || recap?.cardWonByTeam;
		return { roundsWon: recap && won ? recap.roundNumber : 0 };
	}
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
