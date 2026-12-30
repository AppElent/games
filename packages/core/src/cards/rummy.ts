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
	SUITS,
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

/**
 * Every legal meld in `hand`, best first: every set and every window of a
 * suit, so a stray card of the suit cannot hide a run (a high-ace run past a
 * five), plus the contiguous windows from both ends. Each is listed once by
 * its faces: searches take the cards with `takeByFace`, so the second copy of
 * a card in a two-deck game can make its own meld.
 */
export function everyMeld(hand: readonly CardId[], rules: RummyRules) {
	const seen = new Set<string>();
	const found: MeldShape[] = [];
	const add = (cards: CardId[]) => {
		const key = cards.map(cardFace).sort().join(" ");
		const shape = seen.has(key) ? null : buildMeld(cards, rules);
		seen.add(key);
		if (shape) {
			found.push(shape);
		}
	};
	for (const shape of [
		...candidateMelds(hand, rules),
		...candidateMelds([...hand].reverse(), rules),
	]) {
		add(shape.cards);
	}
	const jokers = hand.filter(isJoker);
	const faces = new Set<string>();
	const naturals = hand.filter((card) => {
		const face = cardFace(card);
		if (isJoker(card) || faces.has(face)) {
			return false;
		}
		faces.add(face);
		return true;
	});
	// Sets: some of each rank, jokers making up the rest.
	for (const rank of RANKS) {
		const ofRank = naturals.filter((card) => parseCard(card).rank === rank);
		for (let real = rules.minNaturals; real <= ofRank.length; real += 1) {
			for (const picked of combinations(ofRank, real)) {
				for (
					let wild = 0;
					wild <= jokers.length && real + wild <= SUITS.length;
					wild += 1
				) {
					if (real + wild >= rules.minMeldSize) {
						add([...picked, ...jokers.slice(0, wild)]);
					}
				}
			}
		}
	}
	// Runs: every window of positions, jokers in the gaps and at either end.
	for (const suit of SUITS) {
		const byPosition = new Map<number, CardId>();
		for (const card of naturals) {
			const parsed = parseCard(card);
			if (!parsed.joker && parsed.suit === suit) {
				const position = RANKS.indexOf(parsed.rank) + 1;
				byPosition.set(position, card);
				if (position === 1) {
					byPosition.set(14, card);
				}
			}
		}
		for (let low = 1; low <= 14; low += 1) {
			const cards: CardId[] = [];
			let real = 0;
			let wild = 0;
			for (let high = low; high <= Math.min(14, low + 12); high += 1) {
				const natural = byPosition.get(high);
				// A low and a high ace are the same card.
				if (natural && !cards.includes(natural)) {
					cards.push(natural);
					real += 1;
				} else if (wild < jokers.length) {
					cards.push(jokers[wild]);
					wild += 1;
				} else {
					break;
				}
				if (cards.length >= rules.minMeldSize && real >= rules.minNaturals) {
					add([...cards]);
					// Spare jokers may also stand in for real cards another meld
					// needs.
					for (const swapped of standIns(cards, jokers.slice(wild), rules)) {
						add(swapped);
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
	for (const shape of everyMeld(hand, rules)) {
		const found = takeByFace(remaining, shape.cards);
		const built = found && buildMeld(found.taken, rules);
		if (found && built && found.left.length >= 1) {
			remaining.splice(0, remaining.length, ...found.left);
			chosen.push(built);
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

/** Every way to pick `size` cards from `pool`, in order. */
function combinations<T>(pool: readonly T[], size: number): T[][] {
	if (size === 0) {
		return [[]];
	}
	return pool.flatMap((first, index) =>
		combinations(pool.slice(index + 1), size - 1).map((rest) => [
			first,
			...rest,
		]),
	);
}

/**
 * `cards` taken out of `pool` by face, so either copy of a card in a two-deck
 * game, or any joker, will do: the cards taken, in `cards`' order, and what is
 * left. `prefer`, the card that must be laid, goes first for its face. Null
 * when `pool` lacks one.
 */
function takeByFace(
	pool: readonly CardId[],
	cards: readonly CardId[],
	prefer: CardId | null = null,
) {
	const left = [...pool];
	const taken: CardId[] = [];
	for (const card of cards) {
		const preferred =
			prefer !== null && cardFace(prefer) === cardFace(card)
				? left.indexOf(prefer)
				: -1;
		const exact = preferred >= 0 ? preferred : left.indexOf(card);
		const index =
			exact >= 0
				? exact
				: left.findIndex((held) => cardFace(held) === cardFace(card));
		if (index < 0) {
			return null;
		}
		taken.push(left[index]);
		left.splice(index, 1);
	}
	return { taken, left };
}

/** The most real cards spare jokers replace in one run candidate, so the search stays bounded. */
const MAX_STAND_INS = 2;

/**
 * `cards` with up to `MAX_STAND_INS` of its real cards, never `fixed`, swapped
 * for `spare` jokers, keeping the fewest real cards a meld needs: the run
 * leaves those cards free for another meld.
 */
function standIns(
	cards: readonly CardId[],
	spare: readonly CardId[],
	rules: MeldRules,
	fixed: CardId | null = null,
): CardId[][] {
	const real = cards.flatMap((used, at) =>
		isJoker(used) || used === fixed ? [] : [at],
	);
	const naturals = cards.filter((used) => !isJoker(used)).length;
	const most = Math.min(
		MAX_STAND_INS,
		spare.length,
		naturals - rules.minNaturals,
	);
	const found: CardId[][] = [];
	for (let count = 1; count <= most; count += 1) {
		for (const picked of combinations(real, count)) {
			found.push(
				cards.map((used, at) => {
					const slot = picked.indexOf(at);
					return slot < 0 ? used : spare[slot];
				}),
			);
		}
	}
	return found;
}

/** Every legal meld with `card` in it, from `card` plus `others`. */
function meldsWith(card: CardId, others: readonly CardId[], rules: MeldRules) {
	const found: MeldShape[] = [];
	const keep = (cards: CardId[]) => {
		const shape = buildMeld(cards, rules);
		if (shape?.cards.includes(card)) {
			found.push(shape);
		}
	};
	const parsed = parseCard(card);
	const jokers = others.filter(isJoker);
	const faces = new Set<string>();
	const naturals = others.filter((held) => {
		const face = cardFace(held);
		if (isJoker(held) || faces.has(face)) {
			return false;
		}
		faces.add(face);
		return true;
	});
	// Sets: the card with others of its rank, jokers filling in.
	for (const rank of parsed.joker ? RANKS : [parsed.rank]) {
		const pool = [
			...naturals.filter((held) => parseCard(held).rank === rank),
			...jokers,
		];
		for (let size = rules.minMeldSize - 1; size < SUITS.length; size += 1) {
			for (const picked of combinations(pool, size)) {
				// A set's first card has to be a real one.
				keep(parsed.joker ? [...picked, card] : [card, ...picked]);
			}
		}
	}
	// Runs: every window of positions with the card in it, jokers in the gaps.
	for (const suit of parsed.joker ? SUITS : [parsed.suit]) {
		const byPosition = new Map<number, CardId>();
		for (const held of naturals) {
			const other = parseCard(held);
			if (!other.joker && other.suit === suit) {
				const position = RANKS.indexOf(other.rank) + 1;
				byPosition.set(position, held);
				if (position === 1) {
					byPosition.set(14, held);
				}
			}
		}
		if (!parsed.joker) {
			const position = RANKS.indexOf(parsed.rank) + 1;
			byPosition.set(position, card);
			if (position === 1) {
				byPosition.set(14, card);
			}
		}
		for (let low = 1; low <= 14; low += 1) {
			for (
				let high = low + rules.minMeldSize - 1;
				high <= Math.min(14, low + 12);
				high += 1
			) {
				const spare = [...jokers];
				if (parsed.joker) {
					spare.unshift(card);
				}
				const cards: CardId[] = [];
				let fits = true;
				for (let position = low; position <= high && fits; position += 1) {
					const natural = byPosition.get(position);
					if (natural && !cards.includes(natural)) {
						cards.push(natural);
					} else if (spare.length > 0) {
						cards.push(spare.shift() as CardId);
					} else {
						fits = false;
					}
				}
				if (fits) {
					keep(cards);
					// Spare jokers may also stand in for real cards.
					for (const swapped of standIns(cards, spare, rules, card)) {
						keep(swapped);
					}
				}
			}
		}
	}
	return found.sort((a, b) => meldPoints(b, rules) - meldPoints(a, rules));
}

/** Melds from `hand` for an opening: every legal one, plus three of each four. */
function openingCandidates(hand: readonly CardId[], rules: RummyRules) {
	const shapes = everyMeld(hand, rules);
	const smaller = shapes.flatMap((shape) =>
		shape.kind === "set" && shape.cards.length > rules.minMeldSize
			? shape.cards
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

/** Search budget for one opening, so a bot's move stays quick. */
const OPENING_SEARCH_LIMIT = 4000;

/**
 * The first answer `accept` gives for an opening from `hand`: melds added to
 * `melds` (worth `points`) until there is at least one and the opening points
 * are reached. Each combination is tried, not just the greedy one, so a card
 * a later step needs can stay in hand.
 */
function searchOpening<T>(
	rules: RummyRules,
	hand: readonly CardId[],
	melds: readonly CardId[][],
	points: number,
	accept: (melds: CardId[][], rest: CardId[]) => T | null,
): T | null {
	const candidates = openingCandidates(hand, rules);
	let budget = OPENING_SEARCH_LIMIT;
	const visit = (
		from: number,
		chosen: CardId[][],
		rest: CardId[],
		total: number,
	): T | null => {
		budget -= 1;
		if (chosen.length > 0 && total >= rules.openingPoints) {
			return accept(chosen, rest);
		}
		for (
			let index = from;
			index < candidates.length && budget > 0;
			index += 1
		) {
			const shape = candidates[index];
			const picked = takeByFace(rest, shape.cards);
			if (!picked) {
				continue;
			}
			// The same index again: a second copy may make the meld twice.
			const found = visit(
				index,
				[...chosen, picked.taken],
				picked.left,
				total + meldPoints(shape, rules),
			);
			if (found) {
				return found;
			}
		}
		return null;
	};
	return visit(0, [...melds], [...hand], points);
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
 * on the table, if need be after swapping other held cards for jokers there
 * (the first swap is the lay-down returned; the rest follow). A
 * player who has not opened needs the opening points in the same lay-down.
 * Under `discardMustBeUsed` the discard may be taken only when this finds one,
 * and no lay-down may leave it without one, so the taker can always finish
 * the turn.
 */
export function discardPlan(
	rules: RummyRules,
	state: RummyState,
	seat: number,
	hand: readonly CardId[],
	card: CardId,
): RummyLayDown | null {
	return planWithSwaps(rules, state, seat, hand, card, new Set());
}

/**
 * `discardPlan`, skipping the hands and tables in `failed`: swaps in another
 * order reach the same hand and table, so each is searched once.
 */
function planWithSwaps(
	rules: RummyRules,
	state: RummyState,
	seat: number,
	hand: readonly CardId[],
	card: CardId,
	failed: Set<string>,
): RummyLayDown | null {
	const key = [
		state.opened[seat],
		[...hand].sort().join(" "),
		...state.melds.map((meld) => meld.cards.join(" ")),
	].join("|");
	if (failed.has(key)) {
		return null;
	}
	const plan = searchSwaps(rules, state, seat, hand, card, failed);
	if (!plan) {
		failed.add(key);
	}
	return plan;
}

/** The search behind `planWithSwaps`. */
function searchSwaps(
	rules: RummyRules,
	state: RummyState,
	seat: number,
	hand: readonly CardId[],
	card: CardId,
	failed: Set<string>,
): RummyLayDown | null {
	const direct = directPlan(rules, state, seat, hand, card, failed);
	// A lay-down without a new meld only counts for a player who has opened.
	if (direct || !state.opened[seat]) {
		return direct;
	}
	for (const [index, meld] of state.melds.entries()) {
		for (const held of new Set(hand)) {
			const swapped = held === card ? null : swapJoker(meld, held);
			if (!swapped) {
				continue;
			}
			const after = [...hand];
			removeCard(after, held);
			after.push(swapped.joker);
			const melds = replaced(state.melds, index, swapped.meld);
			// Each swap takes a joker off the table, so this ends.
			const next = { ...state, melds };
			if (planWithSwaps(rules, next, seat, after, card, failed)) {
				return { swaps: [{ meldId: meld.id, card: held }] };
			}
		}
	}
	return null;
}

/** `discardPlan` without a swap first. */
function directPlan(
	rules: RummyRules,
	state: RummyState,
	seat: number,
	hand: readonly CardId[],
	card: CardId,
	failed: Set<string>,
): RummyLayDown | null {
	const opened = state.opened[seat];
	const others = [...hand];
	removeCard(others, card);
	for (const shape of meldsWith(card, others, rules)) {
		const rest = [...hand];
		for (const used of shape.cards) {
			removeCard(rest, used);
		}
		const plan = opened
			? leavesEnough(state, rest.length)
				? { melds: [shape.cards] }
				: null
			: searchOpening(
					rules,
					rest,
					[shape.cards],
					meldPoints(shape, rules),
					(melds, left) =>
						leavesEnough(state, left.length) ? { melds } : null,
				);
		if (plan) {
			return plan;
		}
	}
	if (opened) {
		return tableUse(state, hand, card);
	}
	// Open from the rest of the hand, then lay the card on the table, or swap
	// a held card for a joker in the same lay-down to use the card with next.
	return searchOpening(rules, others, [], 0, (melds, rest) => {
		const onTable = tableUse(state, [...rest, card], card);
		return onTable
			? { melds, ...onTable }
			: swapAfterOpening(rules, state, seat, melds, rest, card, failed);
	});
}

/**
 * An opening of `melds` plus a swap of a card from `rest` for a joker, after
 * which the opened seat can still lay `card`, if need be after more swaps
 * (those follow, as in `discardPlan`); null when no swap does it.
 */
function swapAfterOpening(
	rules: RummyRules,
	state: RummyState,
	seat: number,
	melds: CardId[][],
	rest: readonly CardId[],
	card: CardId,
	failed: Set<string>,
): RummyLayDown | null {
	const built = melds.map((cards, index) => {
		const meld = buildMeld(cards, rules) as MeldShape;
		return { ...meld, id: state.nextMeldId + index };
	});
	const table = [...state.melds, ...built];
	const opened = {
		...state,
		opened: state.opened.map((was, other) => was || other === seat),
		nextMeldId: state.nextMeldId + built.length,
	};
	for (const [index, meld] of table.entries()) {
		for (const held of new Set(rest)) {
			const swapped = swapJoker(meld, held);
			if (!swapped) {
				continue;
			}
			const after = rest.filter((kept) => kept !== held);
			const next = { ...opened, melds: replaced(table, index, swapped.meld) };
			// Each swap takes a joker off the table, so this ends.
			if (
				planWithSwaps(
					rules,
					next,
					seat,
					[...after, swapped.joker, card],
					card,
					failed,
				)
			) {
				return { melds, swaps: [{ meldId: meld.id, card: held }] };
			}
		}
	}
	return null;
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
	// Going out in one go is `goOutPlan`'s, tried before this.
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

/** `list` with the item at `index` replaced. */
function replaced<T>(list: readonly T[], index: number, item: T) {
	return list.map((other, at) => (at === index ? item : other));
}

/** Search budgets for going out, so a bot's move stays quick. */
const OUT_SEARCH_LIMIT = 2000;
const LAY_OFF_SEARCH_LIMIT = 200;

/**
 * Swaps and additions that put all of `rest` but one card on `table`, or null
 * when the search finds none. Swaps come first, as in `applyLayDown`, and a
 * swapped-out joker can go on in turn. `mustUse` may not be the card left.
 */
function layOff(
	table: readonly Meld[],
	rest: readonly CardId[],
	mustUse: CardId | null,
): Required<Pick<RummyLayDown, "additions" | "swaps">> | null {
	// A card no table meld could ever take stays in hand: two of them, and
	// there is no going out.
	const stuck = rest.filter((card) => {
		const parsed = parseCard(card);
		return (
			!parsed.joker &&
			!table.some((meld) =>
				meld.kind === "set"
					? meld.rank === parsed.rank
					: meld.suit === parsed.suit,
			)
		);
	});
	if (stuck.length > 1) {
		return null;
	}
	let budget = LAY_OFF_SEARCH_LIMIT;
	type Step = Required<Pick<RummyLayDown, "additions" | "swaps">>;
	const visit = (melds: Meld[], left: CardId[], done: Step): Step | null => {
		budget -= 1;
		if (left.length === 1) {
			return left[0] === mustUse ? null : done;
		}
		// The taken card and a copy of it play the same, but only one may stay.
		const key = (card: CardId) => (card === mustUse ? card : cardFace(card));
		const moves: Array<() => Step | null> = [];
		for (const [index, meld] of melds.entries()) {
			const seen = new Set<string>();
			for (const card of left) {
				if (seen.has(key(card))) {
					continue;
				}
				seen.add(key(card));
				const after = left.filter((held) => held !== card);
				const swapped = done.additions.length ? null : swapJoker(meld, card);
				if (swapped) {
					moves.push(() =>
						visit(
							replaced(melds, index, swapped.meld),
							[...after, swapped.joker],
							{
								...done,
								swaps: [...done.swaps, { meldId: meld.id, card }],
							},
						),
					);
				}
				const extended = extendMeld(meld, card);
				if (extended) {
					moves.push(() =>
						visit(replaced(melds, index, extended), after, {
							...done,
							additions: [
								...done.additions,
								{ meldId: meld.id, cards: [card] },
							],
						}),
					);
				}
			}
		}
		for (const move of moves) {
			if (budget <= 0) {
				return null;
			}
			const found = move();
			if (found) {
				return found;
			}
		}
		return null;
	};
	return visit([...table], [...rest], { swaps: [], additions: [] });
}

/**
 * One lay-down that leaves a single card to discard, so `seat` goes out this
 * turn: new melds from `hand` (with the opening points if it has not opened),
 * then the rest on the table. `taken`, when given, must be among the cards
 * laid. Null when the search finds none.
 */
function goOutPlan(
	rules: RummyRules,
	state: RummyState,
	seat: number,
	hand: readonly CardId[],
	taken: CardId | null,
): RummyLayDown | null {
	if (!leavesEnough(state, 1)) {
		return null;
	}
	const opened = state.opened[seat];
	const candidates = everyMeld(hand, rules);
	// Cards no meld in hand takes and no table meld could: more than one, and
	// the last discard can't take them all.
	const stuck = hand.filter((card) => {
		const parsed = parseCard(card);
		return (
			!parsed.joker &&
			!candidates.some((shape) =>
				shape.cards.some((used) => cardFace(used) === cardFace(card)),
			) &&
			!state.melds.some((meld) =>
				meld.kind === "set"
					? meld.rank === parsed.rank
					: meld.suit === parsed.suit,
			)
		);
	});
	if (stuck.length > 1) {
		return null;
	}
	let budget = OUT_SEARCH_LIMIT;
	// `chosen` holds the cards as submitted and the meld `applyLayDown` builds
	// from them, so a recovered joker is the one it really gives back.
	type Chosen = { cards: CardId[]; meld: MeldShape };
	const finish = (chosen: Chosen[], rest: CardId[]) => {
		const table = [
			...state.melds,
			...chosen.map(({ meld }, index) => ({
				...meld,
				id: state.nextMeldId + index,
			})),
		];
		const off = layOff(
			table,
			rest,
			taken !== null && rest.includes(taken) ? taken : null,
		);
		const melds = chosen.map(({ cards }) => cards);
		return off && melds.length + off.swaps.length + off.additions.length > 0
			? { melds, ...off }
			: null;
	};
	const visit = (
		from: number,
		chosen: Chosen[],
		rest: CardId[],
		points: number,
	): RummyLayDown | null => {
		budget -= 1;
		if (opened || (chosen.length > 0 && points >= rules.openingPoints)) {
			const plan = finish(chosen, rest);
			if (plan) {
				return plan;
			}
		}
		for (
			let index = from;
			index < candidates.length && budget > 0;
			index += 1
		) {
			const picked = takeByFace(rest, candidates[index].cards, taken);
			const meld = picked && buildMeld(picked.taken, rules);
			// The last card is the discard, so a meld never takes it.
			if (!picked || !meld || picked.left.length === 0) {
				continue;
			}
			// The same index again: a second copy may make the meld twice.
			const found = visit(
				index,
				[...chosen, { cards: picked.taken, meld }],
				picked.left,
				points + meldPoints(meld, rules),
			);
			if (found) {
				return found;
			}
		}
		return null;
	};
	return visit(0, [], [...hand], 0);
}

/**
 * Going out in one go pays extra, so a bot that has not opened does it as soon
 * as it can, however patient it otherwise is. Once open it keeps its pace.
 */
function wantsOut(rules: RummyRules, state: RummyState, seat: number) {
	return !state.opened[seat] && rules.outInOneMultiplier > 1;
}

/** At most one lay-down a turn: new melds, joker swaps and one added card. */
function botLayDown(
	rules: RummyRules,
	state: RummyState,
	seat: number,
): RummyLayDown | null {
	const taken = discardToUse(rules, state);
	const hand = state.hands[seat];
	// Autopilot may take over after a lay-down that left the taken card in hand.
	if (taken && hasLaidThisTurn(state, seat)) {
		return discardPlan(rules, state, seat, hand, taken);
	}
	if (hasLaidThisTurn(state, seat)) {
		return null;
	}
	const out = wantsOut(rules, state, seat)
		? goOutPlan(rules, state, seat, hand, taken)
		: null;
	if (out) {
		return out;
	}
	const laying = meldsToLay(rules, state, seat);
	// The taken card goes in now, unless the usual lay-down already uses it.
	if (taken && !laying.some((shape) => shape.cards.includes(taken))) {
		return discardPlan(rules, state, seat, hand, taken);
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
	const withTop = [...hand, top];
	if (
		rules.discardMustBeUsed &&
		!discardPlan(rules, state, seat, withTop, top)
	) {
		return false;
	}
	if (
		wantsOut(rules, state, seat) &&
		goOutPlan(rules, state, seat, withTop, top)
	) {
		return true;
	}
	if (rules.discardMustBeUsed) {
		return true;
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
