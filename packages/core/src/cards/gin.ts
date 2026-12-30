/**
 * Gin family: two players draw and discard toward a hand of sets and runs.
 * Melds stay hidden in the hand until someone knocks; then the knocker lays
 * their hand open, the other player lays off on the knocker's melds, and the
 * difference in unmatched cards (deadwood) scores.
 *
 * Gin plays the ace low only: A-2-3 is a run, Q-K-A is not.
 */

import { randomOf } from "../bot-strength";
import { GameRuleError } from "../errors";
import { type Rng, shuffle } from "../random";
import type { BotMove } from "../table-engine";
import {
	buildDeck,
	type CardId,
	clone,
	deal,
	parseCard,
	RANKS,
	type Rank,
	removeCard,
	type Suit,
} from "./deck";
import { type CardEvent, pushEvent } from "./events";
import {
	buildMeld,
	extendMeld,
	handPoints,
	type Meld,
	type MeldRules,
	type MeldShape,
} from "./melds";
import { publicTable } from "./table";

export type GinRules = MeldRules & {
	handSize: number;
	/** Most deadwood points a player may knock with. */
	knockLimit: number;
	/**
	 * Oklahoma: the first upcard of each hand sets that hand's knock limit to
	 * its point value, and an ace up allows gin only.
	 */
	oklahoma?: boolean;
	/** Added to the score for going gin (no deadwood at all). */
	ginBonus: number;
	/**
	 * Big gin: with all eleven cards in melds after drawing, a player goes out
	 * without discarding and adds this instead of `ginBonus`. Absent: not allowed.
	 */
	bigGinBonus?: number;
	/** Added to the defender's score when they undercut the knocker. */
	undercutBonus: number;
	/** First to this many points wins the match. */
	targetScore: number;
	/** A hand that leaves this few cards in the stock without a knock is called off. */
	stockFloor: number;
	/**
	 * Optional. The first upcard is offered before anyone draws: the
	 * non-dealer may take it or pass, then the dealer; when both pass, the
	 * non-dealer draws from the stock.
	 */
	upcardPass?: boolean;
	/** Optional. Added at match end for the winner. */
	gameBonus?: number;
	/** Optional. Added at match end for every hand a seat won. */
	boxBonus?: number;
	/** Optional. A winner whose opponent won no hand doubles their match total. */
	shutout?: boolean;
};

/**
 * Points added at match end, per seat, when the table plays match bonuses.
 * `total` is the hand points plus every bonus.
 */
export type GinBonuses = {
	game: number[];
	box: number[];
	/** Hands each seat won, which earned the box bonus. */
	handsWon: number[];
	/** The extra points a shutout adds: the winner's total once more. */
	shutout: number[];
	total: number[];
};

/** How a hand ended. `winner` scored `points`; a void hand scores nobody. */
export type GinHandResult = {
	kind: "knock" | "gin" | "undercut" | "void";
	/**
	 * Big gin: a gin with all eleven cards in melds and no discard. A flag, not
	 * its own kind, so builds that predate it still read the result as a gin.
	 */
	big?: true;
	knocker: number | null;
	winner: number | null;
	points: number;
	/** Each seat's deadwood points when the hand was scored. */
	deadwood: number[];
	/** Each seat's hand as it was scored: its melds and its deadwood. */
	shown: Array<{ melds: CardId[][]; deadwood: CardId[] }>;
	/**
	 * The cards the defender laid off on the knocker's melds, in the order they
	 * went down. They are inside `shown[knocker].melds`. Absent on a void hand and
	 * on a hand scored before this was recorded.
	 */
	laidOff?: CardId[];
};

export type GinState = {
	family: "gin";
	hands: CardId[][];
	stock: CardId[];
	discard: CardId[];
	turn: number;
	dealer: number;
	/** `upcard`: the hand's first upcard is on offer (`upcardPass`). */
	phase: "upcard" | "draw" | "play" | "layoff" | "handOver" | "finished";
	/** Hand number in the match, from 1. */
	round: number;
	/** Points scored per finished hand, one entry per seat. */
	scores: number[][];
	/** Taken from the discard pile this turn: may not go straight back. */
	takenDiscard: CardId | null;
	/**
	 * This hand's knock limit under Oklahoma, from its first upcard. Absent when
	 * the rules' `knockLimit` holds, and on tables dealt before Oklahoma.
	 */
	knockLimit?: number;
	/**
	 * Who knocked this hand. Their melds are on the table; their hand is their
	 * deadwood. `big` marks big gin: out with eleven melded cards, no discard.
	 */
	knock: { seat: number; gin: boolean; big?: true } | null;
	/** The knocker's melds, with the cards laid off on them. */
	melds: Meld[];
	nextMeldId: number;
	result: GinHandResult | null;
	winners: number[];
	/**
	 * Seats that passed this hand's first upcard. Once both have, the
	 * non-dealer must draw from the stock; cleared by that draw. Optional, so
	 * tables dealt before the upcard pass still read.
	 */
	upcardPassed?: number[];
	/** Set when a match with match bonuses ends. Optional for older tables. */
	bonuses?: GinBonuses | null;
	events: CardEvent[];
	nextSeq: number;
};

export type GinAction =
	| { type: "drawStock" }
	| { type: "takeDiscard" }
	| { type: "discard"; card: CardId }
	| { type: "passUpcard" }
	/**
	 * `melds`: the arrangement to lay open, when the knocker chose one;
	 * otherwise the one with the least deadwood.
	 */
	| { type: "knock"; card: CardId; melds?: CardId[][] }
	| { type: "bigGin" }
	| { type: "layOff"; meldId: number; cards: CardId[] }
	| { type: "finishLayoff" }
	| { type: "nextRound" };

/** Keyed by action type, so a new action cannot be left out. */
export const GIN_ACTIONS: Record<GinAction["type"], true> = {
	drawStock: true,
	takeDiscard: true,
	passUpcard: true,
	discard: true,
	knock: true,
	bigGin: true,
	layOff: true,
	finishLayoff: true,
	nextRound: true,
};

export type GinView = {
	family: "gin";
	phase: GinState["phase"];
	turn: number;
	round: number;
	targetScore: number;
	/** This hand's knock limit under Oklahoma; null when the rules' limit holds. */
	knockLimit: number | null;
	top: CardId | null;
	underTop: CardId[];
	stockCount: number;
	handCounts: number[];
	hand: CardId[];
	takenDiscard: CardId | null;
	knock: GinState["knock"];
	/** The knocker's melds, public from the knock on. */
	melds: Meld[];
	/** The knocker's unmatched cards, laid open with the melds. */
	knockerDeadwood: CardId[];
	scores: number[][];
	totals: number[];
	result: GinHandResult | null;
	winners: number[];
	/** Seats that passed the first upcard this hand. */
	upcardPassed: number[];
	/** Match bonuses once a match that plays them ends; null otherwise. */
	bonuses: GinBonuses | null;
	events: CardEvent[];
};

/** A run's top must stay at the king: the ace counts low only. */
function aceLow<M extends MeldShape>(meld: M | null): M | null {
	if (!meld || meld.kind === "set") {
		return meld;
	}
	return meld.low + meld.cards.length - 1 <= RANKS.length ? meld : null;
}

/** The set or run these cards form under gin rules, or null. */
export function ginMeld(cards: readonly CardId[], rules: GinRules) {
	return aceLow(buildMeld(cards, rules));
}

/** The meld with `card` added, ace low only; null when it doesn't fit. */
function ginExtend(meld: Meld, card: CardId): Meld | null {
	const extended = aceLow(extendMeld(meld, card));
	if (extended || meld.kind === "set") {
		return extended;
	}
	// extendMeld tries an ace above the king first, so put it below a run from 2 here.
	const parsed = parseCard(card);
	return !parsed.joker &&
		parsed.rank === "A" &&
		parsed.suit === meld.suit &&
		meld.low === 2
		? { ...meld, cards: [card, ...meld.cards], low: 1 }
		: null;
}

/**
 * An order in which all of `cards` lay off onto the meld, or null when they
 * don't all fit. Tapping order does not matter.
 */
export function fitLayoff(meld: Meld, cards: readonly CardId[]) {
	const left = [...cards];
	const order: CardId[] = [];
	let current = meld;
	while (left.length > 0) {
		const index = left.findIndex((card) => ginExtend(current, card));
		if (index < 0) {
			return null;
		}
		const [card] = left.splice(index, 1);
		current = ginExtend(current, card) as Meld;
		order.push(card);
	}
	return { order, meld: current };
}

const rankIndex = (card: CardId) => RANKS.indexOf(parseCard(card).rank as Rank);

/** Every set and run these cards could form: sets of three or four, runs of any length. */
function possibleMelds(hand: readonly CardId[], rules: GinRules) {
	const found: MeldShape[] = [];
	const byRank = new Map<Rank, CardId[]>();
	const bySuit = new Map<Suit, CardId[]>();
	for (const card of hand) {
		const parsed = parseCard(card);
		if (parsed.joker) {
			continue;
		}
		byRank.set(parsed.rank, [...(byRank.get(parsed.rank) ?? []), card]);
		bySuit.set(parsed.suit, [...(bySuit.get(parsed.suit) ?? []), card]);
	}
	for (const group of byRank.values()) {
		const subsets =
			group.length === 4
				? [
						group,
						...group.map((_, skip) => group.filter((__, i) => i !== skip)),
					]
				: [group];
		for (const cards of subsets) {
			const shape = ginMeld(cards, rules);
			if (shape) {
				found.push(shape);
			}
		}
	}
	for (const group of bySuit.values()) {
		const cards = [...group].sort((a, b) => rankIndex(a) - rankIndex(b));
		for (let start = 0; start < cards.length; start += 1) {
			for (let end = start + rules.minMeldSize; end <= cards.length; end += 1) {
				const shape = ginMeld(cards.slice(start, end), rules);
				if (!shape) {
					break;
				}
				found.push(shape);
			}
		}
	}
	return found;
}

export type GinArrangement = {
	melds: MeldShape[];
	deadwood: CardId[];
	points: number;
};

/** The melds that leave the least deadwood: what a knock would lay open. */
export function arrangeHand(
	hand: readonly CardId[],
	rules: GinRules,
): GinArrangement {
	const options = possibleMelds(hand, rules);
	let best: GinArrangement = {
		melds: [],
		deadwood: [...hand],
		points: handPoints(hand, rules),
	};
	const used = new Set<CardId>();
	const chosen: MeldShape[] = [];
	const search = (start: number) => {
		const deadwood = hand.filter((card) => !used.has(card));
		const points = handPoints(deadwood, rules);
		if (points < best.points) {
			best = { melds: [...chosen], deadwood, points };
		}
		for (let index = start; index < options.length; index += 1) {
			const meld = options[index];
			if (meld.cards.some((card) => used.has(card))) {
				continue;
			}
			for (const card of meld.cards) {
				used.add(card);
			}
			chosen.push(meld);
			search(index + 1);
			chosen.pop();
			for (const card of meld.cards) {
				used.delete(card);
			}
		}
	};
	search(0);
	return best;
}

/**
 * Every way to lay these cards open as melds with at most `limit` deadwood
 * points, least deadwood first. A run may stop short, or a whole meld stay in
 * the deadwood, to keep the defender from laying off on it. Arrangements that
 * leave a card one of their sets could take don't count: the defender can't
 * lay off on a set what the knocker holds. The first is what `arrangeHand`
 * picks.
 */
export function knockArrangements(
	hand: readonly CardId[],
	rules: GinRules,
	limit = rules.knockLimit,
): GinArrangement[] {
	const options = possibleMelds(hand, rules);
	const found: GinArrangement[] = [];
	const used = new Set<CardId>();
	const chosen: MeldShape[] = [];
	const search = (start: number) => {
		const deadwood = hand.filter((card) => !used.has(card));
		const points = handPoints(deadwood, rules);
		const wasted = deadwood.some((card) =>
			chosen.some(
				(meld) => meld.kind === "set" && ginMeld([...meld.cards, card], rules),
			),
		);
		if (points <= limit && !wasted) {
			found.push({ melds: [...chosen], deadwood, points });
		}
		for (let index = start; index < options.length; index += 1) {
			const meld = options[index];
			if (meld.cards.some((card) => used.has(card))) {
				continue;
			}
			for (const card of meld.cards) {
				used.add(card);
			}
			chosen.push(meld);
			search(index + 1);
			chosen.pop();
			for (const card of meld.cards) {
				used.delete(card);
			}
		}
	};
	search(0);
	const best = arrangeHand(hand, rules);
	// Runs that split one line of a suit differently leave the defender the
	// same ends, so arrangements count once per set, run cards and deadwood.
	const key = (arrangement: GinArrangement) => {
		const sets = arrangement.melds
			.filter((meld) => meld.kind === "set")
			.map((meld) => [...meld.cards].sort().join())
			.sort();
		const runs = arrangement.melds
			.filter((meld) => meld.kind === "run")
			.flatMap((meld) => meld.cards)
			.sort();
		return [...sets, runs.join(), [...arrangement.deadwood].sort().join()].join(
			"|",
		);
	};
	const seen = new Set<string>([key(best)]);
	const others = found
		.filter((arrangement) => {
			const id = key(arrangement);
			if (seen.has(id)) {
				return false;
			}
			seen.add(id);
			return true;
		})
		.sort((a, b) => a.points - b.points);
	return best.points <= limit ? [best, ...others] : others;
}

/**
 * The arrangement the knocker asked for, checked against their hand: every
 * meld valid, no card twice, every card from `hand`. Null when it isn't.
 */
export function checkArrangement(
	hand: readonly CardId[],
	melds: readonly (readonly CardId[])[],
	rules: GinRules,
): GinArrangement | null {
	const used = new Set<CardId>();
	const shapes: MeldShape[] = [];
	for (const cards of melds) {
		for (const card of cards) {
			if (used.has(card) || !hand.includes(card)) {
				return null;
			}
			used.add(card);
		}
		const shape = ginMeld(cards, rules);
		if (!shape) {
			return null;
		}
		shapes.push(shape);
	}
	const deadwood = hand.filter((card) => !used.has(card));
	return { melds: shapes, deadwood, points: handPoints(deadwood, rules) };
}

/**
 * The discard that leaves the least deadwood, never the card just taken from
 * the pile. Ties shed the highest card.
 */
export function bestDiscard(
	hand: readonly CardId[],
	rules: GinRules,
	forbidden: CardId | null,
) {
	let best: { card: CardId; points: number } | null = null;
	for (const card of hand) {
		if (card === forbidden) {
			continue;
		}
		const rest = hand.filter((held) => held !== card);
		const points = arrangeHand(rest, rules).points;
		if (
			!best ||
			points < best.points ||
			(points === best.points &&
				handPoints([card], rules) > handPoints([best.card], rules))
		) {
			best = { card, points };
		}
	}
	return best;
}

/** The most deadwood a knock may leave this hand. */
export function ginKnockLimit(
	rules: GinRules,
	state: Pick<GinState, "knockLimit">,
) {
	return state.knockLimit ?? rules.knockLimit;
}

/** Oklahoma's knock limit for an upcard: its point value, but gin only on an ace. */
export function oklahomaLimit(card: CardId, rules: GinRules) {
	const parsed = parseCard(card);
	return parsed.joker || parsed.rank === "A" ? 0 : rules.points[parsed.rank];
}

/** Whether this hand may go out with big gin now: every card in melds, none to discard. */
export function canBigGin(hand: readonly CardId[], rules: GinRules) {
	return (
		rules.bigGinBonus !== undefined &&
		hand.length === rules.handSize + 1 &&
		arrangeHand(hand, rules).points === 0
	);
}

export function createGin(
	rules: GinRules,
	seats: number,
	random: Rng,
	dealer = seats - 1,
	carried?: Pick<GinState, "round" | "scores" | "nextSeq" | "events">,
): GinState {
	const stock = shuffle(buildDeck(1, 0), random);
	const hands = deal(stock, seats, rules.handSize);
	const state: GinState = {
		family: "gin",
		hands,
		stock,
		discard: [stock.pop() as CardId],
		turn: (dealer + 1) % seats,
		dealer,
		phase: rules.upcardPass ? "upcard" : "draw",
		round: carried?.round ?? 1,
		scores: carried?.scores ?? [],
		takenDiscard: null,
		knock: null,
		melds: [],
		nextMeldId: 1,
		result: null,
		winners: [],
		...(rules.upcardPass ? { upcardPassed: [] } : {}),
		events: carried?.events ?? [],
		nextSeq: carried?.nextSeq ?? 0,
	};
	if (rules.oklahoma) {
		state.knockLimit = oklahomaLimit(state.discard[0], rules);
	}
	pushEvent(state, { type: "deal", round: state.round });
	return state;
}

/** Deals so `starter` plays first: the dealer sits one seat before them. */
export function startGin(
	rules: GinRules,
	seats: number,
	random: Rng,
	starter: number,
) {
	return createGin(rules, seats, random, (starter + seats - 1) % seats);
}

/** Who leads the rematch: the seat after the one who led the last hand. */
export function nextGinStarter(state: GinState) {
	return (state.dealer + 2) % state.hands.length;
}

function totalsOf(scores: readonly number[][], seats: number) {
	return Array.from({ length: seats }, (_, seat) =>
		scores.reduce((sum, hand) => sum + (hand[seat] ?? 0), 0),
	);
}

function show(
	melds: ReadonlyArray<{ cards: CardId[] }>,
	deadwood: readonly CardId[],
) {
	return {
		melds: melds.map((meld) => [...meld.cards]),
		deadwood: [...deadwood],
	};
}

function endHand(
	rules: GinRules,
	state: GinState,
	result: Omit<GinHandResult, "shown">,
	shown: GinHandResult["shown"],
) {
	const row = state.hands.map((_, seat) =>
		seat === result.winner ? result.points : 0,
	);
	state.scores.push(row);
	state.result = { ...result, shown };
	state.takenDiscard = null;
	if (result.kind === "void" || result.winner === null) {
		pushEvent(state, { type: "roundEnd", winner: null, round: state.round });
	} else {
		pushEvent(state, {
			type: "handEnd",
			winner: result.winner,
			kind: result.kind,
			points: result.points,
			...(result.big ? { big: true as const } : {}),
		});
	}
	const totals = totalsOf(state.scores, state.hands.length);
	const reached = totals.flatMap((total, seat) =>
		total >= rules.targetScore ? [seat] : [],
	);
	if (reached.length > 0) {
		state.phase = "finished";
		state.winners = reached;
		state.bonuses = matchBonuses(rules, state, totals);
		pushEvent(state, { type: "win", seats: reached });
		return;
	}
	state.phase = "handOver";
}

/** The match bonuses for a finished match, or null when the table doesn't play them. */
function matchBonuses(
	rules: GinRules,
	state: GinState,
	totals: readonly number[],
): GinBonuses | null {
	if (!rules.gameBonus && !rules.boxBonus && !rules.shutout) {
		return null;
	}
	const seats = state.hands.map((_, seat) => seat);
	const handsWon = seats.map(
		(seat) => state.scores.filter((row) => (row[seat] ?? 0) > 0).length,
	);
	const game = seats.map((seat) =>
		state.winners.includes(seat) ? (rules.gameBonus ?? 0) : 0,
	);
	const box = seats.map((seat) => handsWon[seat] * (rules.boxBonus ?? 0));
	const before = seats.map((seat) => totals[seat] + game[seat] + box[seat]);
	const shutout = seats.map((seat) =>
		rules.shutout &&
		state.winners.includes(seat) &&
		seats.every((other) => other === seat || handsWon[other] === 0)
			? before[seat]
			: 0,
	);
	return {
		game,
		box,
		handsWon,
		shutout,
		total: seats.map((seat) => before[seat] + shutout[seat]),
	};
}

/** Nobody knocked before the stock ran low: the hand scores nothing. */
function voidHand(rules: GinRules, state: GinState) {
	const arranged = state.hands.map((hand) => arrangeHand(hand, rules));
	endHand(
		rules,
		state,
		{
			kind: "void",
			knocker: null,
			winner: null,
			points: 0,
			deadwood: arranged.map((hand) => hand.points),
		},
		arranged.map((hand) => show(hand.melds, hand.deadwood)),
	);
}

/** Every card laid off since the knock, in order. */
function laidOffSince(state: GinState) {
	const knocked = state.events.map((event) => event.type).lastIndexOf("knock");
	return knocked < 0
		? []
		: state.events
				.slice(knocked)
				.flatMap((event) => (event.type === "layoff" ? event.cards : []));
}

/** Scores a knock once the defender has laid off, or a gin straight away. */
function scoreKnock(rules: GinRules, state: GinState) {
	const knock = state.knock as NonNullable<GinState["knock"]>;
	const knocker = knock.seat;
	const defender = (knocker + 1) % state.hands.length;
	const knockerPoints = handPoints(state.hands[knocker], rules);
	const defence = arrangeHand(state.hands[defender], rules);
	const deadwood = state.hands.map((_, seat) =>
		seat === knocker ? knockerPoints : defence.points,
	);
	const shown = state.hands.map((hand, seat) =>
		seat === knocker
			? show(state.melds, hand)
			: show(defence.melds, defence.deadwood),
	);
	const base = { knocker, deadwood, laidOff: laidOffSince(state) };
	if (knock.gin) {
		const big = knock.big === true;
		endHand(
			rules,
			state,
			{
				...base,
				kind: "gin",
				...(big ? { big: true as const } : {}),
				winner: knocker,
				points:
					defence.points +
					(big ? (rules.bigGinBonus ?? rules.ginBonus) : rules.ginBonus),
			},
			shown,
		);
		return;
	}
	if (defence.points <= knockerPoints) {
		endHand(
			rules,
			state,
			{
				...base,
				kind: "undercut",
				winner: defender,
				points: knockerPoints - defence.points + rules.undercutBonus,
			},
			shown,
		);
		return;
	}
	endHand(
		rules,
		state,
		{
			...base,
			kind: "knock",
			winner: knocker,
			points: defence.points - knockerPoints,
		},
		shown,
	);
}

/**
 * Lays the knocker's melds open and scores a gin at once, or hands the
 * defender the turn to lay off. Big gin is a gin with no discard.
 */
function goOut(
	rules: GinRules,
	state: GinState,
	seat: number,
	arranged: GinArrangement,
	big = false,
) {
	const meldIds: number[] = [];
	for (const shape of arranged.melds) {
		const id = state.nextMeldId;
		state.nextMeldId += 1;
		state.melds.push({ ...shape, id });
		meldIds.push(id);
	}
	state.hands[seat] = arranged.deadwood;
	const gin = arranged.points === 0;
	state.knock = big ? { seat, gin, big: true } : { seat, gin };
	state.takenDiscard = null;
	if (meldIds.length > 0) {
		pushEvent(state, { type: "meld", seat, meldIds, opened: false });
	}
	pushEvent(
		state,
		big
			? { type: "knock", seat, gin, big: true }
			: { type: "knock", seat, gin },
	);
	if (gin) {
		scoreKnock(rules, state);
		return state;
	}
	state.phase = "layoff";
	state.turn = (seat + 1) % state.hands.length;
	return state;
}

function requireTurn(
	state: GinState,
	seat: number,
	phase: "upcard" | "draw" | "play",
) {
	if (state.phase === "handOver" || state.phase === "finished") {
		throw new GameRuleError("noActiveRound");
	}
	if (state.phase === "layoff") {
		throw new GameRuleError("cardsAfterKnock");
	}
	if (state.turn !== seat) {
		throw new GameRuleError("notYourTurn");
	}
	if (phase === "upcard" || state.phase === "upcard") {
		if (state.phase !== phase) {
			throw new GameRuleError(
				phase === "upcard" ? "cardsNoUpcard" : "cardsUpcardFirst",
			);
		}
		return;
	}
	if (state.phase !== phase) {
		throw new GameRuleError(
			phase === "draw" ? "cardsAlreadyDrew" : "cardsDrawFirst",
		);
	}
}

function requireLayoff(state: GinState, seat: number) {
	if (state.phase === "handOver" || state.phase === "finished") {
		throw new GameRuleError("noActiveRound");
	}
	if (state.phase !== "layoff") {
		throw new GameRuleError("cardsNoKnock");
	}
	if (state.turn !== seat) {
		throw new GameRuleError("notYourTurn");
	}
}

function requireDiscardable(state: GinState, seat: number, card: CardId) {
	if (!state.hands[seat].includes(card)) {
		throw new GameRuleError("cardsNotInHand");
	}
	if (card === state.takenDiscard) {
		throw new GameRuleError("cardsCannotReturnDiscard");
	}
}

/** Takes a card out of the hand to discard it, or refuses. */
function takeForDiscard(state: GinState, seat: number, card: CardId) {
	requireDiscardable(state, seat, card);
	removeCard(state.hands[seat], card);
	state.discard.push(card);
	state.takenDiscard = null;
	pushEvent(state, { type: "discard", seat, card });
}

export function applyGin(
	rules: GinRules,
	previous: GinState,
	seat: number,
	action: GinAction,
	random: Rng,
): GinState {
	const state = clone(previous);
	switch (action.type) {
		case "nextRound": {
			if (state.phase !== "handOver") {
				throw new GameRuleError("currentGameNotFinished");
			}
			return createGin(
				rules,
				state.hands.length,
				random,
				(state.dealer + 1) % state.hands.length,
				{
					round: state.round + 1,
					scores: state.scores,
					nextSeq: state.nextSeq,
					events: state.events,
				},
			);
		}
		case "drawStock": {
			requireTurn(state, seat, "draw");
			delete state.upcardPassed;
			const card = state.stock.pop();
			if (!card) {
				voidHand(rules, state);
				return state;
			}
			state.hands[seat].push(card);
			state.phase = "play";
			pushEvent(state, { type: "draw", seat, count: 1, source: "stock" });
			return state;
		}
		case "takeDiscard": {
			if (state.phase === "upcard" && state.turn === seat) {
				delete state.upcardPassed;
			} else {
				requireTurn(state, seat, "draw");
				if (state.upcardPassed?.length === state.hands.length) {
					throw new GameRuleError("cardsUpcardPassed");
				}
			}
			const card = state.discard.pop();
			if (!card) {
				throw new GameRuleError("cardsDiscardEmpty");
			}
			state.hands[seat].push(card);
			state.takenDiscard = card;
			state.phase = "play";
			pushEvent(state, { type: "draw", seat, count: 1, source: "discard" });
			return state;
		}
		case "passUpcard": {
			requireTurn(state, seat, "upcard");
			const passed = [...(state.upcardPassed ?? []), seat];
			state.upcardPassed = passed;
			pushEvent(state, { type: "pass", seat });
			const nonDealer = (state.dealer + 1) % state.hands.length;
			state.turn = (seat + 1) % state.hands.length;
			if (passed.length === state.hands.length) {
				state.turn = nonDealer;
				state.phase = "draw";
			}
			return state;
		}
		case "discard": {
			requireTurn(state, seat, "play");
			takeForDiscard(state, seat, action.card);
			if (state.stock.length <= rules.stockFloor) {
				voidHand(rules, state);
				return state;
			}
			state.turn = (state.turn + 1) % state.hands.length;
			state.phase = "draw";
			return state;
		}
		case "knock": {
			requireTurn(state, seat, "play");
			requireDiscardable(state, seat, action.card);
			const rest = state.hands[seat].filter((card) => card !== action.card);
			const arranged = action.melds
				? checkArrangement(rest, action.melds, rules)
				: arrangeHand(rest, rules);
			if (!arranged) {
				throw new GameRuleError("cardsKnockMeldsInvalid");
			}
			const limit = ginKnockLimit(rules, state);
			if (arranged.points > limit) {
				throw new GameRuleError(
					limit === 0 ? "cardsGinOnly" : "cardsKnockTooHigh",
					{ deadwood: arranged.points, limit },
				);
			}
			takeForDiscard(state, seat, action.card);
			return goOut(rules, state, seat, arranged);
		}
		case "bigGin": {
			requireTurn(state, seat, "play");
			if (rules.bigGinBonus === undefined) {
				throw new GameRuleError("cardsNoBigGin");
			}
			if (!canBigGin(state.hands[seat], rules)) {
				throw new GameRuleError("cardsNotBigGin");
			}
			return goOut(
				rules,
				state,
				seat,
				arrangeHand(state.hands[seat], rules),
				true,
			);
		}
		case "layOff": {
			requireLayoff(state, seat);
			if (action.cards.length === 0) {
				throw new GameRuleError("cardsNothingToLay");
			}
			const index = state.melds.findIndex((meld) => meld.id === action.meldId);
			if (index < 0) {
				throw new GameRuleError("cardsInvalidMeld");
			}
			const hand = state.hands[seat];
			if (
				new Set(action.cards).size !== action.cards.length ||
				action.cards.some((card) => !hand.includes(card))
			) {
				throw new GameRuleError("cardsNotInHand");
			}
			const fitted = fitLayoff(state.melds[index], action.cards);
			if (!fitted) {
				throw new GameRuleError("cardsDoesNotExtend");
			}
			for (const card of action.cards) {
				removeCard(hand, card);
			}
			state.melds[index] = fitted.meld;
			pushEvent(state, {
				type: "layoff",
				seat,
				meldId: action.meldId,
				cards: fitted.order,
			});
			return state;
		}
		case "finishLayoff": {
			requireLayoff(state, seat);
			scoreKnock(rules, state);
			return state;
		}
	}
}

export function viewGin(
	rules: GinRules,
	state: GinState,
	seat: number | null,
): GinView {
	const live =
		state.phase === "upcard" ||
		state.phase === "draw" ||
		state.phase === "play";
	const isTurn = seat !== null && state.turn === seat && live;
	return {
		family: "gin",
		phase: state.phase,
		turn: state.turn,
		round: state.round,
		targetScore: rules.targetScore,
		knockLimit: state.knockLimit ?? null,
		top: state.discard[state.discard.length - 1] ?? null,
		...publicTable(state),
		hand: seat === null ? [] : state.hands[seat],
		takenDiscard: isTurn ? state.takenDiscard : null,
		knock: state.knock,
		melds: state.melds,
		knockerDeadwood: state.knock ? state.hands[state.knock.seat] : [],
		scores: state.scores,
		totals: totalsOf(state.scores, state.hands.length),
		result: state.result,
		winners: state.winners,
		upcardPassed: state.upcardPassed ?? [],
		bonuses: state.bonuses ?? null,
		events: state.events,
	};
}

// The computer player, which also plays autopiloted seats.

/** Lays off one card at a time, and only a card that lowers its deadwood. */
function botLayoff(rules: GinRules, state: GinState, seat: number) {
	const hand = state.hands[seat];
	const now = arrangeHand(hand, rules).points;
	for (const card of hand) {
		const rest = hand.filter((held) => held !== card);
		if (arrangeHand(rest, rules).points >= now) {
			continue;
		}
		const meld = state.melds.find((candidate) => fitLayoff(candidate, [card]));
		if (meld) {
			return { meldId: meld.id, cards: [card] };
		}
	}
	return null;
}

export function botGinMove(
	rules: GinRules,
	state: GinState,
	bots: readonly number[],
): BotMove<GinAction> | null {
	if (state.phase === "handOver") {
		// Humans deal the next hand, unless all of them are on autopilot.
		return bots.length === state.hands.length
			? { seat: bots[0], action: { type: "nextRound" }, pace: "reaction" }
			: null;
	}
	if (state.phase === "finished" || !bots.includes(state.turn)) {
		return null;
	}
	const seat = state.turn;
	const hand = state.hands[seat];
	if (state.phase === "layoff") {
		const layOff = botLayoff(rules, state, seat);
		return {
			seat,
			action: layOff ? { type: "layOff", ...layOff } : { type: "finishLayoff" },
			pace: "followUp",
		};
	}
	if (state.phase === "upcard" || state.phase === "draw") {
		const top = state.discard[state.discard.length - 1];
		const now = arrangeHand(hand, rules).points;
		const mayTake =
			state.phase === "upcard" ||
			state.upcardPassed?.length !== state.hands.length;
		if (top && mayTake && canBigGin([...hand, top], rules)) {
			return { seat, action: { type: "takeDiscard" }, pace: "turn" };
		}
		const taking =
			top && mayTake ? bestDiscard([...hand, top], rules, top) : null;
		const take = taking !== null && taking.points < now;
		return {
			seat,
			action: take
				? { type: "takeDiscard" }
				: state.phase === "upcard"
					? { type: "passUpcard" }
					: { type: "drawStock" },
			pace: "turn",
		};
	}
	if (canBigGin(hand, rules)) {
		return { seat, action: { type: "bigGin" }, pace: "followUp" };
	}
	const choice = bestDiscard(hand, rules, state.takenDiscard) as {
		card: CardId;
		points: number;
	};
	return {
		seat,
		action:
			choice.points <= ginKnockLimit(rules, state)
				? { type: "knock", card: choice.card }
				: { type: "discard", card: choice.card },
		pace: "followUp",
	};
}

/**
 * A weaker bot's move in place of `move`: a random card to discard, never the
 * one just taken. A knock stays a knock: a random discard could not go out.
 */
export function wildGinMove(
	_rules: GinRules,
	state: GinState,
	move: BotMove<GinAction>,
	random: Rng,
): GinAction | null {
	if (move.action.type !== "discard") return null;
	const allowed = state.hands[move.seat].filter(
		(card) => card !== state.takenDiscard,
	);
	return allowed.length > 1
		? { type: "discard", card: randomOf(allowed, random) }
		: null;
}
