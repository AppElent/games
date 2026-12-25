/**
 * The `SoundState` of a card or dice table, read from the envelope every table
 * query returns (`convex/lib/tableGames.ts`). Web and the phone both call it,
 * so a table sounds the same on each.
 */
import type { SoundState } from "./sound";

type TableEvent = { seq: number; type: string } & Record<string, unknown>;

/** What every card and dice table query gives the client. */
export type SoundTable = {
	status: "lobby" | "playing" | "finished";
	you: number | null;
	seats: readonly { autopilot: boolean }[];
	view: {
		/** The family's phase; some phases wait on everyone, not on `turn`. */
		phase?: string;
		turn?: number;
		round?: number;
		winners?: readonly number[];
		/** Liar's dice only: this seat's cup. */
		yourDice?: unknown;
		events: readonly TableEvent[];
	} | null;
};

/** Card moves that put a card on the table. */
const PLAYS = new Set(["play", "discard", "meld", "layoff", "hit", "double"]);

/** Phases where `turn` names no one to move: stakes, passing, a hand's end. */
const NO_TURN_PHASES = new Set([
	"stake",
	"passing",
	"roundOver",
	"handOver",
	"finished",
]);

function newestEvent(
	events: readonly TableEvent[],
	match: (event: TableEvent) => boolean,
): TableEvent | undefined {
	for (let i = events.length - 1; i >= 0; i -= 1) {
		if (match(events[i])) return events[i];
	}
	return undefined;
}

/**
 * A count that rises with each matching event: the newest one's `seq` plus
 * one, so the log's first event (seq 0) still counts. None in view reads as
 * 0, a drop, which makes no sound.
 */
function newest(
	events: readonly TableEvent[],
	match: (event: TableEvent) => boolean,
): number | undefined {
	const event = newestEvent(events, match);
	return event ? event.seq + 1 : undefined;
}

/** Whether `event` says this seat won the round or hand that just ended. */
function wonRound(event: TableEvent, you: number): boolean {
	switch (event.type) {
		case "roundEnd":
		case "handEnd":
			return event.winner === you;
		case "dealWon":
			return event.seat === you;
		case "settle":
			return ((event.results as number[] | undefined)?.[you] ?? 0) > 0;
		default:
			return false;
	}
}

export function tableSoundState(
	table: SoundTable,
	kind: "cards" | "dice",
): SoundState {
	const { you, status } = table;
	// The query sends no view before the first deal.
	const view = table.view ?? { events: [] };
	const events = view.events ?? [];
	const seated = you !== null;
	const autopilot = seated && table.seats[you]?.autopilot === true;
	// A rematch starts a fresh log and counts from round 1 again, so every
	// counter reads 0 while no game is on; the rematch's first deal, play, roll
	// or round won then rises from there. Ending a game is never a rise.
	const live = status === "playing";
	const rolled = newest(events, (event) => event.type === "roll");
	// The round of the newest deal in the log, 0 before the first. A bank game
	// takes stakes before it deals, so the round number alone would deal too
	// early. A deal out of view falls back to the round, or 0 while staking.
	const dealt = newestEvent(events, (event) => event.type === "deal");
	return {
		deal:
			kind !== "cards"
				? undefined
				: !live
					? 0
					: ((dealt?.round as number | undefined) ??
						(view.phase === "stake" ? 0 : (view.round ?? 1))),
		// The log forgets old events: a play out of view reads as 0, a drop.
		plays:
			kind !== "cards"
				? undefined
				: live
					? (newest(events, (event) => PLAYS.has(event.type)) ?? 0)
					: 0,
		// Liar's dice logs no rolls: every round is a fresh throw of the cups.
		rolls:
			kind !== "dice"
				? undefined
				: live
					? (rolled ?? (view.yourDice !== undefined ? view.round : 0))
					: 0,
		myTurn: seated
			? status === "playing" &&
				!NO_TURN_PHASES.has(view.phase ?? "") &&
				view.turn === you &&
				!autopilot
			: undefined,
		roundsWon: !seated
			? undefined
			: live
				? (newest(events, (event) => wonRound(event, you)) ?? 0)
				: 0,
		won: seated
			? status === "finished" && (view.winners ?? []).includes(you)
			: undefined,
	};
}
