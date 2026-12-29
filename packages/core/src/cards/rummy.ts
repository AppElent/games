/**
 * Rummy family: draw, lay down sets and runs, discard, go out first. Penalty
 * points for what stays in a hand decide a match over several rounds. What
 * differs between games in the family (Jokeren, Rummy 500) is `RummyRules` data.
 */

import { randomOf } from "../bot-strength";
import { GameRuleError } from "../errors";
import { type Rng, shuffle } from "../random";
import type { BotMove } from "../table-engine";
import {
	buildDeck,
	type CardId,
	cardFace,
	clone,
	deal,
	isJoker,
	parseCard,
	RANKS,
	type Rank,
	removeCard,
} from "./deck";
import { type CardEvent, pushEvent } from "./events";
import {
	buildMeld,
	extendMeld,
	handPoints,
	type Meld,
	type MeldRules,
	type MeldShape,
	meldPoints,
	swapJoker,
} from "./melds";
import { drawWithReshuffle, publicTable } from "./table";

export type RummyRules = MeldRules & {
	decks: number;
	jokers: number;
	handSize: number;
	/** Points a player's first lay-down must reach in one turn. */
	openingPoints: number;
	/** The top of the discard pile may be drawn instead of the stock. */
	takeFromDiscard: boolean;
	/**
	 * The taken discard must go into a meld on the same turn: it may only be
	 * taken when it can, no lay-down may leave it without a way in, and the
	 * turn cannot end on a discard until it has gone in.
	 */
	discardMustBeUsed: boolean;
	/**
	 * Multiplies the others' penalty points when a player who had not opened
	 * lays down their whole hand in one turn (in één keer uit). 1 is no bonus.
	 */
	outInOneMultiplier: number;
	/** Rounds in a match; lowest penalty total wins. */
	rounds: number;
	/** Turns before a stalled round is called off and scored as it stands. */
	maxTurnsPerRound: number;
};

export type RummyState = {
	family: "rummy";
	hands: CardId[][];
	stock: CardId[];
	discard: CardId[];
	melds: Meld[];
	nextMeldId: number;
	opened: boolean[];
	turn: number;
	dealer: number;
	phase: "draw" | "play" | "roundOver" | "finished";
	round: number;
	/** Penalty points per finished round, one entry per seat. */
	scores: number[][];
	/** Taken from the discard pile this turn: may not go straight back. */
	takenDiscard: CardId | null;
	/** The seat to play opened on this turn. Optional: older tables lack it. */
	openedThisTurn?: boolean;
	/** The card taken from the discard pile this turn has gone into a meld. */
	discardUsed?: boolean;
	/** What the last round's penalty points were multiplied by; absent is 1. */
	roundMultiplier?: number;
	turnsPlayed: number;
	roundWinner: number | null;
	winners: number[];
	events: CardEvent[];
	nextSeq: number;
};

type RummyLayDown = {
	melds?: CardId[][];
	additions?: Array<{ meldId: number; cards: CardId[] }>;
	swaps?: Array<{ meldId: number; card: CardId }>;
};

export type RummyAction =
	| { type: "drawStock" }
	| { type: "takeDiscard" }
	| ({ type: "layDown" } & RummyLayDown)
	| { type: "discard"; card: CardId }
	| { type: "nextRound" };

/** Keyed by action type, so a new action cannot be left out. */
export const RUMMY_ACTIONS: Record<RummyAction["type"], true> = {
	drawStock: true,
	takeDiscard: true,
	layDown: true,
	discard: true,
	nextRound: true,
};

export type RummyView = {
	family: "rummy";
	phase: RummyState["phase"];
	turn: number;
	round: number;
	totalRounds: number;
	top: CardId | null;
	underTop: CardId[];
	stockCount: number;
	melds: Meld[];
	opened: boolean[];
	handCounts: number[];
	hand: CardId[];
	takenDiscard: CardId | null;
	/** Under `discardMustBeUsed`: the taken card, until it goes into a meld. */
	discardToUse: CardId | null;
	scores: number[][];
	totals: number[];
	roundWinner: number | null;
	/** 2 when the round's winner went out in one turn under that house rule. */
	roundMultiplier: number;
	/** Everyone's hand, only once the round is over. */
	revealed: CardId[][] | null;
	winners: number[];
	events: CardEvent[];
};

export function createRummy(
	rules: RummyRules,
	seats: number,
	random: Rng,
	dealer = seats - 1,
	carried?: Pick<RummyState, "round" | "scores" | "nextSeq" | "events">,
): RummyState {
	const stock = shuffle(buildDeck(rules.decks, rules.jokers), random);
	const hands = deal(stock, seats, rules.handSize);
	const state: RummyState = {
		family: "rummy",
		hands,
		stock,
		discard: [stock.pop() as CardId],
		melds: [],
		nextMeldId: 1,
		opened: hands.map(() => false),
		turn: (dealer + 1) % seats,
		dealer,
		phase: "draw",
		round: carried?.round ?? 1,
		scores: carried?.scores ?? [],
		takenDiscard: null,
		openedThisTurn: false,
		discardUsed: false,
		turnsPlayed: 0,
		roundWinner: null,
		winners: [],
		events: carried?.events ?? [],
		nextSeq: carried?.nextSeq ?? 0,
	};
	pushEvent(state, { type: "deal", round: state.round });
	return state;
}

/** Deals so `starter` plays first: the dealer sits one seat before them. */
export function startRummy(
	rules: RummyRules,
	seats: number,
	random: Rng,
	starter: number,
) {
	return createRummy(rules, seats, random, (starter + seats - 1) % seats);
}

/** Who leads the rematch: the seat after the one who led the last round. */
export function nextRummyStarter(state: RummyState) {
	return (state.dealer + 2) % state.hands.length;
}

function totalsOf(scores: readonly number[][], seats: number) {
	return Array.from({ length: seats }, (_, seat) =>
		scores.reduce((sum, round) => sum + (round[seat] ?? 0), 0),
	);
}

function endRound(rules: RummyRules, state: RummyState, winner: number | null) {
	const inOne =
		winner !== null &&
		state.openedThisTurn === true &&
		rules.outInOneMultiplier > 1;
	const multiplier = inOne ? rules.outInOneMultiplier : 1;
	const round = state.hands.map((hand) => handPoints(hand, rules) * multiplier);
	state.scores.push(round);
	state.roundWinner = winner;
	state.roundMultiplier = multiplier;
	pushEvent(state, {
		type: "roundEnd",
		winner,
		round: state.round,
		...(inOne ? { inOne: true } : {}),
	});
	if (state.round >= rules.rounds) {
		state.phase = "finished";
		const totals = totalsOf(state.scores, state.hands.length);
		const lowest = Math.min(...totals);
		state.winners = totals.flatMap((total, seat) =>
			total === lowest ? [seat] : [],
		);
		pushEvent(state, { type: "win", seats: state.winners });
		return;
	}
	state.phase = "roundOver";
}

function requireTurn(state: RummyState, seat: number, phase: "draw" | "play") {
	if (state.phase === "roundOver" || state.phase === "finished") {
		throw new GameRuleError("noActiveRound");
	}
	if (state.turn !== seat) {
		throw new GameRuleError("notYourTurn");
	}
	if (state.phase !== phase) {
		throw new GameRuleError(
			phase === "draw" ? "cardsAlreadyDrew" : "cardsDrawFirst",
		);
	}
}

function applyLayDown(
	rules: RummyRules,
	state: RummyState,
	seat: number,
	action: RummyLayDown,
) {
	const hand = state.hands[seat];
	const newMelds = action.melds ?? [];
	const additions = action.additions ?? [];
	const swaps = action.swaps ?? [];
	if (newMelds.length + additions.length + swaps.length === 0) {
		throw new GameRuleError("cardsNothingToLay");
	}
	const taken = state.takenDiscard;
	if (
		taken !== null &&
		[
			...newMelds.flat(),
			...additions.flatMap((addition) => addition.cards),
			...swaps.map((swap) => swap.card),
		].includes(taken)
	) {
		state.discardUsed = true;
	}
	const take = (card: CardId) => {
		if (!removeCard(hand, card)) {
			throw new GameRuleError("cardsNotInHand");
		}
	};

	const built: MeldShape[] = [];
	for (const cards of newMelds) {
		const shape = buildMeld(cards, rules);
		if (!shape) {
			throw new GameRuleError("cardsInvalidMeld");
		}
		for (const card of cards) {
			take(card);
		}
		built.push(shape);
	}
	if (!state.opened[seat]) {
		const points = built.reduce(
			(sum, shape) => sum + meldPoints(shape, rules),
			0,
		);
		if (points < rules.openingPoints) {
			throw new GameRuleError("cardsOpeningTooLow", {
				needed: rules.openingPoints,
				have: points,
			});
		}
	}
	const meldIds: number[] = [];
	for (const shape of built) {
		const id = state.nextMeldId;
		state.nextMeldId += 1;
		state.melds.push({ ...shape, id });
		meldIds.push(id);
	}
	if (built.length > 0) {
		if (!state.opened[seat]) {
			state.openedThisTurn = true;
		}
		pushEvent(state, {
			type: "meld",
			seat,
			meldIds,
			opened: !state.opened[seat],
		});
		state.opened[seat] = true;
	}

	const meldAt = (meldId: number) => {
		const index = state.melds.findIndex((meld) => meld.id === meldId);
		if (index < 0) {
			throw new GameRuleError("cardsInvalidMeld");
		}
		return index;
	};
	// Swaps come first so a freed joker can be used by the additions.
	for (const swap of swaps) {
		const index = meldAt(swap.meldId);
		const swapped = swapJoker(state.melds[index], swap.card);
		if (!swapped) {
			throw new GameRuleError("cardsCannotSwap");
		}
		take(swap.card);
		state.melds[index] = swapped.meld;
		hand.push(swapped.joker);
		pushEvent(state, {
			type: "swap",
			seat,
			meldId: swap.meldId,
			card: swap.card,
		});
	}
	for (const addition of additions) {
		const index = meldAt(addition.meldId);
		for (const card of addition.cards) {
			const extended = extendMeld(state.melds[index], card);
			if (!extended) {
				throw new GameRuleError("cardsDoesNotExtend");
			}
			take(card);
			state.melds[index] = extended;
		}
		pushEvent(state, {
			type: "layoff",
			seat,
			meldId: addition.meldId,
			cards: addition.cards,
		});
	}
	if (hand.length === 0) {
		throw new GameRuleError("cardsKeepOneToDiscard");
	}
	// Going out takes a last discard, so holding only one card is the same thing.
	if (hand.length === 1 && state.turnsPlayed < state.hands.length - 1) {
		throw new GameRuleError("cardsEveryoneGetsATurn");
	}
	const unused = discardToUse(rules, state);
	if (unused && !discardPlan(rules, state, seat, hand, unused)) {
		throw new GameRuleError("cardsKeepDiscardUsable");
	}
}

/** The card taken this turn that must still go into a meld, if any. */
function discardToUse(rules: RummyRules, state: RummyState) {
	return rules.discardMustBeUsed &&
		state.takenDiscard !== null &&
		!state.discardUsed
		? state.takenDiscard
		: null;
}

export function applyRummy(
	rules: RummyRules,
	previous: RummyState,
	seat: number,
	action: RummyAction,
	random: Rng,
): RummyState {
	const state = clone(previous);
	switch (action.type) {
		case "nextRound": {
			if (state.phase !== "roundOver") {
				throw new GameRuleError("currentGameNotFinished");
			}
			return createRummy(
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
			const drawn = drawWithReshuffle(state, 1, random);
			if (drawn.length === 0) {
				endRound(rules, state, null);
				return state;
			}
			state.hands[seat].push(drawn[0]);
			state.phase = "play";
			pushEvent(state, { type: "draw", seat, count: 1, source: "stock" });
			return state;
		}
		case "takeDiscard": {
			requireTurn(state, seat, "draw");
			if (!rules.takeFromDiscard) {
				throw new GameRuleError("cardsStockOnly");
			}
			const card = state.discard.at(-1);
			if (!card) {
				throw new GameRuleError("cardsDiscardEmpty");
			}
			if (
				rules.discardMustBeUsed &&
				!discardPlan(rules, state, seat, [...state.hands[seat], card], card)
			) {
				throw new GameRuleError("cardsDiscardMustBeUsed");
			}
			state.discard.pop();
			state.hands[seat].push(card);
			state.takenDiscard = card;
			state.discardUsed = false;
			state.phase = "play";
			pushEvent(state, { type: "draw", seat, count: 1, source: "discard" });
			return state;
		}
		case "layDown": {
			requireTurn(state, seat, "play");
			applyLayDown(rules, state, seat, action);
			return state;
		}
		case "discard": {
			requireTurn(state, seat, "play");
			const hand = state.hands[seat];
			if (!hand.includes(action.card)) {
				throw new GameRuleError("cardsNotInHand");
			}
			if (action.card === state.takenDiscard && hand.length > 1) {
				throw new GameRuleError("cardsCannotReturnDiscard");
			}
			if (discardToUse(rules, state)) {
				throw new GameRuleError("cardsUseDiscardFirst");
			}
			removeCard(hand, action.card);
			state.discard.push(action.card);
			state.takenDiscard = null;
			state.discardUsed = false;
			pushEvent(state, { type: "discard", seat, card: action.card });
			if (hand.length === 0) {
				endRound(rules, state, seat);
				return state;
			}
			state.turnsPlayed += 1;
			if (state.turnsPlayed >= rules.maxTurnsPerRound) {
				endRound(rules, state, null);
				return state;
			}
			state.turn = (state.turn + 1) % state.hands.length;
			state.phase = "draw";
			state.openedThisTurn = false;
			return state;
		}
	}
}

export function viewRummy(
	rules: RummyRules,
	state: RummyState,
	seat: number | null,
): RummyView {
	const ended = state.phase === "roundOver" || state.phase === "finished";
	const isTurn = seat !== null && state.turn === seat && !ended;
	return {
		family: "rummy",
		phase: state.phase,
		turn: state.turn,
		round: state.round,
		totalRounds: rules.rounds,
		top: state.discard[state.discard.length - 1] ?? null,
		...publicTable(state),
		melds: state.melds,
		opened: state.opened,
		hand: seat === null ? [] : state.hands[seat],
		takenDiscard: isTurn ? state.takenDiscard : null,
		discardToUse: isTurn ? discardToUse(rules, state) : null,
		scores: state.scores,
		totals: totalsOf(state.scores, state.hands.length),
		roundWinner: state.roundWinner,
		roundMultiplier: state.roundMultiplier ?? 1,
		revealed: ended ? state.hands : null,
		winners: state.winners,
		events: state.events,
	};
}

// The computer player, which also plays autopiloted seats.

/** Every meld findable in `hand`, best first. Jokers fill single gaps only. */
function candidateMelds(hand: readonly CardId[], rules: RummyRules) {
	const naturals = hand.filter((card) => !isJoker(card));
	const jokers = hand.filter(isJoker);
	const found: MeldShape[] = [];
	const unique = (cards: CardId[]) => {
		const faces = new Set<string>();
		return cards.filter((card) => {
			const face = cardFace(card);
			if (faces.has(face)) {
				return false;
			}
			faces.add(face);
			return true;
		});
	};
	const groups = new Map<string, CardId[]>();
	for (const card of unique(naturals)) {
		const parsed = parseCard(card);
		if (!parsed.joker) {
			const { rank, suit } = parsed;
			groups.set(`r${rank}`, [...(groups.get(`r${rank}`) ?? []), card]);
			groups.set(`s${suit}`, [...(groups.get(`s${suit}`) ?? []), card]);
		}
	}
	// Only naturals are grouped, so every card here has a rank.
	const rankOf = (card: CardId) => parseCard(card).rank as Rank;
	for (const [key, group] of groups) {
		// Runs are looked for in windows, so a suit has to be in rank order.
		const cards = [...group].sort(
			(a, b) => RANKS.indexOf(rankOf(a)) - RANKS.indexOf(rankOf(b)),
		);
		if (key.startsWith("r")) {
			for (const shape of [
				buildMeld(cards.slice(0, 4), rules),
				cards.length === 2 && jokers[0]
					? buildMeld([...cards, jokers[0]], rules)
					: null,
			]) {
				if (shape) {
					found.push(shape);
				}
			}
			continue;
		}
		// Every contiguous window of the suit, with at most one joker in it.
		for (let start = 0; start < cards.length; start += 1) {
			for (let end = start + 1; end < cards.length; end += 1) {
				const window = cards.slice(start, end + 1);
				const plain = buildMeld(window, rules);
				if (plain) {
					found.push(plain);
				}
				if (jokers[0]) {
					const assisted = buildMeld([...window, jokers[0]], rules);
					if (assisted) {
						found.push(assisted);
					}
				}
			}
		}
	}
	return found.sort((a, b) => meldPoints(b, rules) - meldPoints(a, rules));
}

/** Greedy non-overlapping melds, never spending the last card in hand. */
export function findMelds(hand: readonly CardId[], rules: RummyRules) {
	const remaining = [...hand];
	const chosen: MeldShape[] = [];
	for (const shape of candidateMelds(hand, rules)) {
		const free = shape.cards.every((card) => remaining.includes(card));
		if (free && remaining.length - shape.cards.length >= 1) {
			for (const card of shape.cards) {
				removeCard(remaining, card);
			}
			chosen.push(shape);
		}
	}
	return chosen;
}

/** Whether laying down may leave `held` cards: one only once everyone has had a turn. */
function leavesEnough(state: RummyState, held: number) {
	return (
		held >= 2 || (held === 1 && state.turnsPlayed >= state.hands.length - 1)
	);
}

/** Every meld with `card` in it from `card` plus `others`, including a three of a four. */
function meldsWith(card: CardId, others: readonly CardId[], rules: RummyRules) {
	// The card goes first, so it is kept over a copy of the same face.
	const shapes = candidateMelds([card, ...others], rules).filter((shape) =>
		shape.cards.includes(card),
	);
	const smaller = shapes.flatMap((shape) =>
		shape.kind === "set" && shape.cards.length > rules.minMeldSize
			? shape.cards
					.filter((left) => left !== card)
					.map((left) =>
						buildMeld(
							shape.cards.filter((kept) => kept !== left),
							rules,
						),
					)
					.filter((built): built is MeldShape => built !== null)
			: [],
	);
	return [...shapes, ...smaller];
}

/** Cards from `hand` laid on a table meld in order, `card` among them, at most three. */
function tableUse(
	state: RummyState,
	hand: readonly CardId[],
	card: CardId,
): RummyLayDown | null {
	const others = [...hand];
	removeCard(others, card);
	for (const meld of state.melds) {
		if (swapJoker(meld, card) && leavesEnough(state, hand.length)) {
			return { swaps: [{ meldId: meld.id, card }] };
		}
	}
	const chains = (
		meld: Meld,
		order: CardId[],
		depth: number,
	): CardId[] | null => {
		if (
			order.includes(card) &&
			leavesEnough(state, hand.length - order.length)
		) {
			return order;
		}
		if (depth === 0) {
			return null;
		}
		for (const next of [card, ...others]) {
			if (order.includes(next)) {
				continue;
			}
			const extended = extendMeld(meld, next);
			const found = extended && chains(extended, [...order, next], depth - 1);
			if (found) {
				return found;
			}
		}
		return null;
	};
	for (let depth = 1; depth <= 3; depth += 1) {
		for (const meld of state.melds) {
			const order = chains(meld, [], depth);
			if (order) {
				return { additions: [{ meldId: meld.id, cards: order }] };
			}
		}
	}
	return null;
}

/**
 * A lay-down that puts `card` into a meld this turn, from `hand` (which holds
 * it), or null when none is found: a new meld with it, or, once open, a place
 * on the table. A player who has not opened needs the opening points in the
 * same lay-down. Under `discardMustBeUsed` the discard may be taken only when
 * this finds one, and no lay-down may leave it without one, so the taker can
 * always finish the turn.
 */
export function discardPlan(
	rules: RummyRules,
	state: RummyState,
	seat: number,
	hand: readonly CardId[],
	card: CardId,
): RummyLayDown | null {
	const opened = state.opened[seat];
	const others = [...hand];
	removeCard(others, card);
	/** Melds from `rest` added to `melds` until the opening is reached. */
	const openWith = (rest: CardId[], melds: CardId[][], points: number) => {
		let total = points;
		for (const extra of findMelds(rest, rules)) {
			if (melds.length > 0 && total >= rules.openingPoints) {
				break;
			}
			melds.push(extra.cards);
			total += meldPoints(extra, rules);
			for (const used of extra.cards) {
				removeCard(rest, used);
			}
		}
		return melds.length > 0 && total >= rules.openingPoints;
	};
	for (const shape of meldsWith(card, others, rules)) {
		const rest = [...hand];
		for (const used of shape.cards) {
			removeCard(rest, used);
		}
		const melds = [shape.cards];
		const ready = opened || openWith(rest, melds, meldPoints(shape, rules));
		if (ready && leavesEnough(state, rest.length)) {
			return { melds };
		}
	}
	if (opened) {
		return tableUse(state, hand, card);
	}
	// Open from the rest of the hand, then lay the card on the table.
	const rest = [...others];
	const melds: CardId[][] = [];
	if (!openWith(rest, melds, 0)) {
		return null;
	}
	const onTable = tableUse(state, [...rest, card], card);
	return onTable ? { melds, ...onTable } : null;
}

/** Bots keep their cards for this many rounds of turns, so nobody is rushed out. */
const BOT_PATIENCE_ROUNDS = 3;

/** Whether `seat` already put cards on the table since its latest draw. */
function hasLaidThisTurn(state: RummyState, seat: number) {
	for (let index = state.events.length - 1; index >= 0; index -= 1) {
		const event = state.events[index];
		if (event.type === "draw" && event.seat === seat) {
			return false;
		}
		if (
			(event.type === "meld" ||
				event.type === "layoff" ||
				event.type === "swap") &&
			event.seat === seat
		) {
			return true;
		}
	}
	return false;
}

/**
 * The best melds to put down now. Opening takes only as many as the opening
 * asks; after that, one a turn. People pace themselves too, and it leaves the
 * others time to play.
 */
function meldsToLay(rules: RummyRules, state: RummyState, seat: number) {
	const melds = findMelds(state.hands[seat], rules);
	if (state.opened[seat]) {
		return melds.slice(0, 1);
	}
	const points = melds.reduce(
		(sum, shape) => sum + meldPoints(shape, rules),
		0,
	);
	// Going out in one turn pays extra: no point waiting for it.
	const left =
		state.hands[seat].length -
		melds.reduce((sum, shape) => sum + shape.cards.length, 0);
	if (
		rules.outInOneMultiplier > 1 &&
		left === 1 &&
		points >= rules.openingPoints &&
		leavesEnough(state, left)
	) {
		return melds;
	}
	const patient = state.turnsPlayed < state.hands.length * BOT_PATIENCE_ROUNDS;
	if (patient || points < rules.openingPoints) {
		return [];
	}
	const opening: MeldShape[] = [];
	let total = 0;
	for (const shape of melds) {
		if (total >= rules.openingPoints) {
			break;
		}
		opening.push(shape);
		total += meldPoints(shape, rules);
	}
	return opening;
}

/** At most one lay-down a turn: new melds, joker swaps and one added card. */
function botLayDown(
	rules: RummyRules,
	state: RummyState,
	seat: number,
): RummyLayDown | null {
	if (hasLaidThisTurn(state, seat)) {
		return null;
	}
	const laying = meldsToLay(rules, state, seat);
	const taken = discardToUse(rules, state);
	// The taken card goes in now, unless the usual lay-down already uses it.
	if (taken && !laying.some((shape) => shape.cards.includes(taken))) {
		return discardPlan(rules, state, seat, state.hands[seat], taken);
	}
	const opened = state.opened[seat];
	const remaining = [...state.hands[seat]];
	for (const shape of laying) {
		for (const card of shape.cards) {
			removeCard(remaining, card);
		}
	}
	const swaps: Array<{ meldId: number; card: CardId }> = [];
	const additions: Array<{ meldId: number; cards: CardId[] }> = [];
	if (opened) {
		const table = state.melds.map((meld) => ({ ...meld }));
		// Planned in the order applyLayDown runs them: every swap, then the addition.
		for (let index = 0; index < table.length; index += 1) {
			for (const card of [...remaining]) {
				const swapped = swapJoker(table[index], card);
				if (swapped && remaining.length > 1) {
					swaps.push({ meldId: table[index].id, card });
					table[index] = swapped.meld;
					removeCard(remaining, card);
				}
			}
		}
		for (let index = 0; index < table.length && !additions.length; index += 1) {
			const card = remaining.find((held) => extendMeld(table[index], held));
			if (card && remaining.length > 1) {
				additions.push({ meldId: table[index].id, cards: [card] });
			}
		}
	}
	const newMelds = laying.map((shape) => shape.cards);
	if (newMelds.length + additions.length + swaps.length === 0) {
		return null;
	}
	// Autopilot can take over a human who opened early: it must stay legal too.
	const held = remaining.length + swaps.length - additions.length;
	if (held === 1 && state.turnsPlayed < state.hands.length - 1) {
		return null;
	}
	return { melds: newMelds, additions, swaps };
}

/** The cards `seat` may discard: not the one just taken, unless it is the last. */
function discardable(state: RummyState, seat: number) {
	const hand = state.hands[seat];
	return hand.filter(
		(card) => card !== state.takenDiscard || hand.length === 1,
	);
}

function botDiscard(rules: RummyRules, state: RummyState, seat: number) {
	const hand = state.hands[seat];
	const allowed = discardable(state, seat);
	const naturals = allowed.filter((card) => !isJoker(card));
	const pool = naturals.length > 0 ? naturals : allowed;
	const neighbours = (card: CardId) => {
		const parsed = parseCard(card);
		if (parsed.joker) {
			return 0;
		}
		return hand.filter((held) => {
			const other = parseCard(held);
			if (held === card || other.joker) {
				return false;
			}
			return (
				other.rank === parsed.rank ||
				(other.suit === parsed.suit &&
					Math.abs(RANKS.indexOf(other.rank) - RANKS.indexOf(parsed.rank)) <= 2)
			);
		}).length;
	};
	return [...pool].sort(
		(a, b) =>
			neighbours(a) - neighbours(b) ||
			handPoints([b], rules) - handPoints([a], rules),
	)[0];
}

function discardHelps(rules: RummyRules, state: RummyState, seat: number) {
	const top = state.discard[state.discard.length - 1];
	if (!top || !rules.takeFromDiscard) {
		return false;
	}
	const hand = state.hands[seat];
	if (rules.discardMustBeUsed) {
		return discardPlan(rules, state, seat, [...hand, top], top) !== null;
	}
	const before = findMelds(hand, rules);
	const after = findMelds([...hand, top], rules);
	const score = (melds: MeldShape[]) =>
		melds.reduce((sum, shape) => sum + meldPoints(shape, rules), 0);
	const usable = state.opened[seat] || score(after) >= rules.openingPoints;
	return (
		usable &&
		!isJoker(top) &&
		(score(after) > score(before) ||
			(state.opened[seat] &&
				state.melds.some((meld) => extendMeld(meld, top) !== null)))
	);
}

export function botRummyMove(
	rules: RummyRules,
	state: RummyState,
	bots: readonly number[],
): BotMove<RummyAction> | null {
	if (state.phase === "roundOver") {
		// Humans start the next round, unless all of them are on autopilot.
		return bots.length === state.hands.length
			? { seat: bots[0], action: { type: "nextRound" }, pace: "reaction" }
			: null;
	}
	if (state.phase === "finished" || !bots.includes(state.turn)) {
		return null;
	}
	const seat = state.turn;
	if (state.phase === "draw") {
		return {
			seat,
			action: discardHelps(rules, state, seat)
				? { type: "takeDiscard" }
				: { type: "drawStock" },
			pace: "turn",
		};
	}
	const layDown = botLayDown(rules, state, seat);
	if (layDown) {
		return { seat, action: { type: "layDown", ...layDown }, pace: "followUp" };
	}
	return {
		seat,
		action: { type: "discard", card: botDiscard(rules, state, seat) },
		pace: "followUp",
	};
}

/** A weaker bot's move in place of `move`: a random card to discard. */
export function wildRummyMove(
	_rules: RummyRules,
	state: RummyState,
	move: BotMove<RummyAction>,
	random: Rng,
): RummyAction | null {
	if (move.action.type !== "discard") return null;
	const allowed = discardable(state, move.seat);
	return allowed.length > 1
		? { type: "discard", card: randomOf(allowed, random) }
		: null;
}
