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

function newest(
	events: readonly TableEvent[],
	match: (event: TableEvent) => boolean,
): number | undefined {
	for (let i = events.length - 1; i >= 0; i -= 1) {
		if (match(events[i])) return events[i].seq;
	}
	return undefined;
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
	const rolled = newest(events, (event) => event.type === "roll");
	return {
		// A card game deals when it starts and at each new round; a game with
		// one deal (shedding) has no round.
		deal:
			kind === "cards"
				? status === "lobby"
					? "lobby"
					: (view.round ?? 1)
				: undefined,
		// The log forgets old events: a play out of view reads as 0, a drop.
		plays:
			kind === "cards"
				? (newest(events, (event) => PLAYS.has(event.type)) ?? 0)
				: undefined,
		// Liar's dice logs no rolls: every round is a fresh throw of the cups.
		rolls:
			kind === "dice"
				? (rolled ?? (view.yourDice !== undefined ? view.round : 0))
				: undefined,
		myTurn: seated
			? status === "playing" && view.turn === you && !autopilot
			: undefined,
		roundsWon: seated
			? (newest(events, (event) => wonRound(event, you)) ?? 0)
			: undefined,
		won: seated
			? status === "finished" && (view.winners ?? []).includes(you)
			: undefined,
	};
}
