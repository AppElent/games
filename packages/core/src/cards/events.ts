import type { CardId, Suit } from "./deck";
import type { RoemKind } from "./roem";

/**
 * What just happened at the table, in order. Public: anything hidden (which
 * card someone drew) stays out. Clients animate and caption from this log.
 * A deal's `skipped` seats are out of the match and were dealt nothing.
 */
export type CardEvent = { seq: number } & (
	| {
			type: "deal";
			round: number;
			skipped?: number[];
			/** Cards dealt to each seat; three are animated when absent. */
			perSeat?: number;
			/** The bank was dealt cards too, one per pass. */
			bank?: boolean;
	  }
	| { type: "play"; seat: number; card: CardId; suit?: Suit }
	| { type: "draw"; seat: number; count: number; source: "stock" | "discard" }
	| { type: "penalty"; seat: number; count: number }
	| { type: "skip"; seat: number }
	| { type: "reverse"; direction: 1 | -1 }
	| { type: "again"; seat: number }
	| { type: "pass"; seat: number }
	| { type: "reshuffle" }
	| { type: "lastCard"; seat: number }
	| { type: "caught"; seat: number; by: number; count: number }
	| { type: "finishPenalty"; seat: number; count: number }
	| { type: "meld"; seat: number; meldIds: number[]; opened: boolean }
	| { type: "layoff"; seat: number; meldId: number; cards: CardId[] }
	| { type: "swap"; seat: number; meldId: number; card: CardId }
	| { type: "discard"; seat: number; card: CardId }
	| { type: "knock"; seat: number; gin: boolean; big?: true }
	/** `inOne`: the winner went out in one turn, for a multiplied score. */
	| { type: "roundEnd"; winner: number | null; round: number; inOne?: boolean }
	| { type: "passReady"; seat: number }
	| { type: "exchange"; shift: number; count: number }
	| { type: "bid"; seat: number; count: number }
	| { type: "trickWon"; seat: number; points: number }
	| { type: "broken"; suit: Suit }
	| { type: "moon"; seat: number }
	/** A raise; `seat` is null when a seat on its last life raised it. */
	| { type: "raise"; seat: number | null; stake: number; blind?: boolean }
	| { type: "stay"; seat: number }
	| { type: "fold"; seat: number; cost: number }
	| { type: "swapHand"; seat: number }
	/** Four of one rank shown face up: the seat wins the deal. */
	| { type: "fourOfAKind"; seat: number; cards: CardId[] }
	/** A witte was claim, face up: true deals again, false costs `cost`. */
	| {
			type: "witteWas";
			seat: number;
			cards: CardId[];
			valid: boolean;
			cost?: number;
	  }
	| { type: "dealWon"; seat: number }
	| { type: "out"; seat: number }
	| { type: "trumpPass"; seat: number }
	| { type: "trump"; seat: number; suit: Suit }
	| { type: "roem"; seat: number; points: number; kinds: RoemKind[] }
	/** A team's seats: the one that went nat, or took every trick. */
	| { type: "nat"; seats: number[] }
	| { type: "pit"; seats: number[] }
	| {
			type: "handEnd";
			winner: number;
			kind: "knock" | "gin" | "undercut";
			points: number;
			/** A big gin; `kind` stays "gin" so older builds still read it. */
			big?: true;
	  }
	| { type: "win"; seats: number[] }
	| { type: "stake"; seat: number; amount: number }
	| { type: "natural"; seat: number }
	| { type: "hit"; seat: number; card: CardId; total: number }
	| { type: "double"; seat: number; card: CardId; total: number }
	| { type: "stand"; seat: number; total: number }
	| { type: "bust"; seat: number; total: number }
	| { type: "bankReveal"; card: CardId; total: number }
	| { type: "bankDraw"; card: CardId; total: number }
	| {
			type: "settle";
			round: number;
			/** Points each seat won (positive) or lost (negative). */
			results: number[];
			bankTotal: number;
	  }
);

type CardEventInput = CardEvent extends infer E
	? E extends CardEvent
		? Omit<E, "seq">
		: never
	: never;

const EVENT_WINDOW = 24;

/** Appends to a bounded log; `seq` keeps counting so clients can diff. */
export function pushEvent(
	state: { events: CardEvent[]; nextSeq: number },
	event: CardEventInput,
) {
	state.events.push({ ...event, seq: state.nextSeq } as CardEvent);
	state.nextSeq += 1;
	if (state.events.length > EVENT_WINDOW) {
		state.events.splice(0, state.events.length - EVENT_WINDOW);
	}
}
