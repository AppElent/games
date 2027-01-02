/**
 * The card-game engine: one contract over the rule families, so the backend
 * and the table UI never name a specific game. To add a game, write a
 * definition under `games/`, list it in `CARD_GAMES`, and add its text to
 * `games.cards.games` in both locales. A game that fits no family needs a new
 * family module and a table component, not a new backend.
 */
import {
	type BotStrength,
	moveAtStrength,
	tableBotStrength,
} from "../bot-strength";
import { GameRuleError } from "../errors";
import type { Rng } from "../random";
import {
	type HouseRule as BaseHouseRule,
	type BotMove,
	normalizeTableOptions,
	type TableEngine,
} from "../table-engine";
import {
	applyBank,
	BANK_ACTIONS,
	type BankAction,
	type BankRules,
	type BankState,
	type BankView,
	botBankMove,
	createBank,
	nextBankStarter,
	viewBank,
	wildBankMove,
} from "./bank";
import { boerenbridge } from "./games/boerenbridge";
import { eenentwintigen } from "./games/eenentwintigen";
import { ginRummy } from "./games/gin-rummy";
import { hartenjagen } from "./games/hartenjagen";
import { jokeren } from "./games/jokeren";
import { klaverjassen } from "./games/klaverjassen";
import { maumau } from "./games/maumau";
import { pesten } from "./games/pesten";
import { toepen } from "./games/toepen";
import {
	applyGin,
	botGinMove,
	GIN_ACTIONS,
	type GinAction,
	type GinRules,
	type GinState,
	type GinView,
	nextGinStarter,
	startGin,
	viewGin,
	wildGinMove,
} from "./gin";
import {
	applyRummy,
	botRummyMove,
	nextRummyStarter,
	RUMMY_ACTIONS,
	type RummyAction,
	type RummyRules,
	type RummyState,
	type RummyView,
	startRummy,
	viewRummy,
	wildRummyMove,
} from "./rummy";
import {
	applyShedding,
	botSheddingMove,
	createShedding,
	nextSheddingStarter,
	SHEDDING_ACTIONS,
	type SheddingAction,
	type SheddingRules,
	type SheddingState,
	type SheddingView,
	viewShedding,
	wildSheddingMove,
} from "./shedding";
import {
	applyTricks,
	botTricksMove,
	createTricks,
	nextTricksStarter,
	TRICKS_ACTIONS,
	type TricksAction,
	type TricksRules,
	type TricksState,
	type TricksView,
	viewTricks,
	wildTricksMove,
} from "./tricks";

export type FeltColor = "oxblood" | "bottle" | "midnight";

type Definition<Family extends string, Rules> = {
	id: string;
	family: Family;
	felt: FeltColor;
	/** A few cards that show the game off on its menu tile. */
	showcase: readonly string[];
	players: { min: number; max: number };
	rules: Rules;
	/** House rules: each one is a patch over `rules`, off by default. */
	options: ReadonlyArray<HouseRule<Rules>>;
};

export type HouseRule<Rules> = BaseHouseRule<Rules> & {
	/**
	 * Special cards this rule turns into plain cards (keys of `rules.powers`).
	 * Several such rules combine, which a `patch` on `powers` could not.
	 */
	withoutPowers?: readonly string[];
	/**
	 * Special cards this rule adds (entries of `rules.powers`), for a card that
	 * is plain unless chosen. Several such rules combine.
	 */
	withPowers?: Rules extends { powers: infer Powers } ? Powers : never;
	/**
	 * Items added to list fields of `rules`. Several such rules combine (two
	 * kinds of hand that may be swapped), which a `patch` would overwrite.
	 */
	append?: { readonly [K in keyof Rules]?: ListField<Rules[K]> };
	/**
	 * The rule counts only at a table of at least this many players; with
	 * fewer it stays off, whatever was chosen. With `on` it is on by default
	 * from that many players.
	 */
	minPlayers?: number;
};

type ListField<Field> =
	NonNullable<Field> extends readonly unknown[] ? NonNullable<Field> : never;

export type CardGameDefinition =
	| Definition<"shedding", SheddingRules>
	| Definition<"rummy", RummyRules>
	| Definition<"bank", BankRules>
	| Definition<"tricks", TricksRules>
	| Definition<"gin", GinRules>;

export const CARD_GAMES = {
	pesten,
	maumau,
	jokeren,
	eenentwintigen,
	hartenjagen,
	toepen,
	klaverjassen,
	boerenbridge,
	"gin-rummy": ginRummy,
} as const satisfies Record<string, CardGameDefinition>;

export type CardGameId = keyof typeof CARD_GAMES;
/** A listed game: a definition whose `id` is one of `CARD_GAME_IDS`. */
export type CardGame = (typeof CARD_GAMES)[CardGameId];
export const CARD_GAME_IDS = Object.keys(CARD_GAMES) as CardGameId[];

export function isCardGameId(value: string): value is CardGameId {
	return (CARD_GAME_IDS as string[]).includes(value);
}

export type CardGameState =
	SheddingState | RummyState | BankState | TricksState | GinState;
export type CardAction =
	SheddingAction | RummyAction | BankAction | TricksAction | GinAction;
type CardView = SheddingView | RummyView | BankView | TricksView | GinView;

export function getCardGame(id: string): CardGame {
	if (!isCardGameId(id)) {
		throw new GameRuleError("gameNotFound");
	}
	return CARD_GAMES[id];
}

/**
 * The games whose tables let the host pick how well the bots play. Each one's
 * Hard bot beats its Easy bot in the simulation in `table-strength.test.ts`;
 * a game where it does not gets no control. Mau Mau has none: with so few
 * special cards, which card a bot plays barely changes who wins (Hard won
 * 261 of 500 games against Easy, p = 0.17).
 */
export const CARD_BOT_STRENGTH_GAMES: readonly CardGameId[] = [
	"pesten",
	"jokeren",
	"eenentwintigen",
	"hartenjagen",
	"toepen",
	"klaverjassen",
	"boerenbridge",
	"gin-rummy",
];

/** Validates house-rule ids and a strength; unknown ones are a client error. */
export function normalizeOptions(
	game: CardGameDefinition,
	options: readonly string[],
) {
	return normalizeTableOptions(
		game.options,
		options,
		(CARD_BOT_STRENGTH_GAMES as readonly string[]).includes(game.id),
	);
}

/**
 * Whether a house rule counts at a table of `seats` players; `null` while the
 * count is not known yet, as when a room waits for friends.
 */
export function houseRuleApplies(
	option: { minPlayers?: number },
	seats: number | null,
) {
	return (
		seats === null ||
		option.minPlayers === undefined ||
		seats >= option.minPlayers
	);
}

/** The chosen house rules that count at a table of `seats` players. */
export function activeOptions(
	game: CardGameDefinition,
	options: readonly string[],
	seats: number | null,
) {
	return options.filter((id) => {
		const option = houseRules(game).find((rule) => rule.id === id);
		return option !== undefined && houseRuleApplies(option, seats);
	});
}

function rulesOf<R>(
	game: { rules: R; options: ReadonlyArray<HouseRule<R>> },
	options: readonly string[],
	seats: number | null,
): R {
	let rules = game.rules;
	for (const option of game.options) {
		if (!options.includes(option.id) || !houseRuleApplies(option, seats)) {
			continue;
		}
		rules = { ...rules, ...option.patch };
		for (const [key, items] of Object.entries(option.append ?? {})) {
			const field = (rules as Record<string, unknown>)[key];
			rules = {
				...rules,
				[key]: [...((field as readonly unknown[]) ?? []), ...(items as [])],
			};
		}
		if (option.withPowers) {
			const powers = (rules as { powers?: Record<string, unknown> }).powers;
			rules = { ...rules, powers: { ...powers, ...option.withPowers } };
		}
		const powers = (rules as { powers?: Record<string, unknown> }).powers;
		if (option.withoutPowers && powers) {
			const kept = { ...powers };
			for (const key of option.withoutPowers) {
				delete kept[key];
			}
			rules = { ...rules, powers: kept };
		}
	}
	return rules;
}

function houseRules(game: CardGameDefinition) {
	return game.options as ReadonlyArray<HouseRule<unknown>>;
}

/** The house rule that turns this special card into a plain one, if the game has it. */
export function plainCardOption(game: CardGameDefinition, power: string) {
	return houseRules(game).find((option) =>
		option.withoutPowers?.includes(power),
	);
}

/** House rules that add a special card the game otherwise plays as a plain one. */
export function addedCardOptions(game: CardGameDefinition) {
	return houseRules(game).flatMap((option) =>
		option.withPowers
			? [
					{
						...option,
						withPowers: option.withPowers as Record<string, unknown>,
					},
				]
			: [],
	);
}

/** House rules that are not about a single special card. */
export function generalOptions(game: CardGameDefinition) {
	return houseRules(game).filter(
		(option) => !option.withoutPowers && !option.withPowers,
	);
}

function rulesFor(
	game: CardGameDefinition,
	options: readonly string[],
	seats: number | null,
) {
	return rulesOf<
		SheddingRules | RummyRules | BankRules | TricksRules | GinRules
	>(game, options, seats);
}

/** Every family keeps one hand per seat, dealt or not, so the state knows its table size. */
function seatsOf(state: CardGameState) {
	return state.hands.length;
}

type FamilyTypes = {
	shedding: {
		rules: SheddingRules;
		state: SheddingState;
		action: SheddingAction;
		view: SheddingView;
	};
	rummy: {
		rules: RummyRules;
		state: RummyState;
		action: RummyAction;
		view: RummyView;
	};
	bank: {
		rules: BankRules;
		state: BankState;
		action: BankAction;
		view: BankView;
	};
	tricks: {
		rules: TricksRules;
		state: TricksState;
		action: TricksAction;
		view: TricksView;
	};
	gin: {
		rules: GinRules;
		state: GinState;
		action: GinAction;
		view: GinView;
	};
};

type Family = keyof FamilyTypes;

/** Everything the engine asks of a rule family. */
type FamilyModule<F extends Family> = {
	actions: Record<FamilyTypes[F]["action"]["type"], true>;
	create: (
		rules: FamilyTypes[F]["rules"],
		seats: number,
		random: Rng,
		starter: number,
	) => FamilyTypes[F]["state"];
	nextStarter: (state: FamilyTypes[F]["state"]) => number;
	apply: (
		rules: FamilyTypes[F]["rules"],
		state: FamilyTypes[F]["state"],
		seat: number,
		action: FamilyTypes[F]["action"],
		random: Rng,
	) => FamilyTypes[F]["state"];
	view: (
		rules: FamilyTypes[F]["rules"],
		state: FamilyTypes[F]["state"],
		seat: number | null,
	) => FamilyTypes[F]["view"];
	bot: (
		rules: FamilyTypes[F]["rules"],
		state: FamilyTypes[F]["state"],
		bots: readonly number[],
		random: Rng,
		strength: BotStrength,
	) => BotMove<FamilyTypes[F]["action"]> | null;
	/** A random legal move of the same kind as the bot's, for a weaker bot. */
	wild: (
		rules: FamilyTypes[F]["rules"],
		state: FamilyTypes[F]["state"],
		move: BotMove<FamilyTypes[F]["action"]>,
		random: Rng,
	) => FamilyTypes[F]["action"] | null;
};

const FAMILIES: { [F in Family]: FamilyModule<F> } = {
	shedding: {
		actions: SHEDDING_ACTIONS,
		create: createShedding,
		nextStarter: nextSheddingStarter,
		apply: applyShedding,
		view: viewShedding,
		bot: botSheddingMove,
		wild: wildSheddingMove,
	},
	rummy: {
		actions: RUMMY_ACTIONS,
		create: startRummy,
		nextStarter: nextRummyStarter,
		apply: applyRummy,
		view: viewRummy,
		bot: botRummyMove,
		wild: wildRummyMove,
	},
	bank: {
		actions: BANK_ACTIONS,
		create: createBank,
		nextStarter: nextBankStarter,
		apply: applyBank,
		view: viewBank,
		bot: botBankMove,
		wild: wildBankMove,
	},
	tricks: {
		actions: TRICKS_ACTIONS,
		create: createTricks,
		nextStarter: nextTricksStarter,
		apply: applyTricks,
		view: viewTricks,
		bot: botTricksMove,
		wild: wildTricksMove,
	},
	gin: {
		actions: GIN_ACTIONS,
		create: startGin,
		nextStarter: nextGinStarter,
		apply: applyGin,
		view: viewGin,
		bot: botGinMove,
		wild: wildGinMove,
	},
};

/** The one cast: a game id picks the family, and its state and actions belong to that family. */
function familyOf(family: Family) {
	return FAMILIES[family] as unknown as FamilyModule<Family>;
}

export function createCardGame(
	game: CardGameDefinition,
	options: readonly string[],
	seats: number,
	random: Rng = Math.random,
	starter = 0,
): CardGameState {
	if (seats < game.players.min || seats > game.players.max) {
		throw new GameRuleError("notEnoughPlayers");
	}
	return familyOf(game.family).create(
		rulesFor(game, options, seats),
		seats,
		random,
		starter,
	);
}

/** Who leads the rematch: the next seat along, so the lead goes round the table. */
export function nextStarter(state: CardGameState) {
	return familyOf(state.family).nextStarter(state);
}

export function applyCardAction(
	game: CardGameDefinition,
	options: readonly string[],
	state: CardGameState,
	seat: number,
	action: CardAction,
	random: Rng = Math.random,
): CardGameState {
	const family = familyOf(game.family);
	if (!Object.keys(family.actions).includes(action.type)) {
		throw new GameRuleError("cardsWrongAction");
	}
	return family.apply(
		rulesFor(game, options, seatsOf(state)),
		state,
		seat,
		action,
		random,
	);
}

/** What one seat may see; `null` is a spectator. Never includes a hand the rules keep hidden. */
export function viewCardGame(
	game: CardGameDefinition,
	options: readonly string[],
	state: CardGameState,
	seat: number | null,
): CardView {
	return familyOf(game.family).view(
		rulesFor(game, options, seatsOf(state)),
		state,
		seat,
	);
}

export function botMove(
	game: CardGameDefinition,
	options: readonly string[],
	state: CardGameState,
	bots: readonly number[],
	random: Rng = Math.random,
): BotMove<CardAction> | null {
	const family = familyOf(game.family);
	const rules = rulesFor(game, options, seatsOf(state));
	const strength = tableBotStrength(options);
	return moveAtStrength(
		family.bot(rules, state, bots, random, strength),
		strength,
		random,
		(move) => {
			const action = family.wild(rules, state, move, random);
			return action ? { ...move, action } : null;
		},
	);
}

type ResolvedRules = {
	[F in Family]: { family: F; rules: FamilyTypes[F]["rules"] };
}[Family];

/**
 * Rules a client needs to render hints, without shipping any game logic twice.
 * `seats` is the table's size, or null while friends are still joining.
 */
export function resolvedRules(
	game: CardGameDefinition,
	options: readonly string[],
	seats: number | null,
) {
	return {
		family: game.family,
		rules: rulesFor(game, options, seats),
	} as ResolvedRules;
}

type RulesOf = { [R in ResolvedRules as R["family"]]: R["rules"] };

/** The game's rules with its house options applied, or null when it plays another family. */
export function familyRules<F extends Family>(
	game: CardGameDefinition,
	options: readonly string[],
	seats: number,
	family: F,
): RulesOf[F] | null {
	const resolved = resolvedRules(game, options, seats);
	return resolved.family === family ? (resolved.rules as RulesOf[F]) : null;
}

/** `TableEngine.waitingOn` for every card family. */
export function cardsWaitingOn(state: CardGameState): number[] {
	switch (state.family) {
		case "shedding":
			return state.phase === "playing" ? [state.turn] : [];
		case "rummy":
			return state.phase === "draw" || state.phase === "play"
				? [state.turn]
				: [];
		case "gin":
			return state.phase === "upcard" ||
				state.phase === "draw" ||
				state.phase === "play" ||
				state.phase === "layoff"
				? [state.turn]
				: [];
		case "bank":
			if (state.phase === "stake") return seatsWhere(state.stakes, isNull);
			return state.phase === "play" ? [state.turn] : [];
		case "tricks":
			switch (state.phase) {
				case "trump":
				case "bidding":
				case "playing":
					return [state.turn];
				case "passing":
					return seatsWhere(state.passing, isNull);
				case "knocking": {
					const knock = state.knock;
					return knock
						? knock.asked.filter((seat) => knock.answers[seat] === null)
						: [];
				}
				default:
					return [];
			}
	}
}

function isNull(value: unknown) {
	return value === null;
}

function seatsWhere<T>(values: readonly T[], test: (value: T) => boolean) {
	return values.flatMap((value, seat) => (test(value) ? [seat] : []));
}

/** The card games as the Convex table module plays them. */
export const CARD_ENGINE: TableEngine<CardGameState, CardAction, CardView> = {
	players: (gameId) => getCardGame(gameId).players,
	normalizeOptions: (gameId, options) =>
		normalizeOptions(getCardGame(gameId), options),
	create: (gameId, options, seats, random, starter) =>
		createCardGame(getCardGame(gameId), options, seats, random, starter),
	apply: (gameId, options, state, seat, action, random) =>
		applyCardAction(getCardGame(gameId), options, state, seat, action, random),
	bot: (gameId, options, state, bots, random) =>
		botMove(getCardGame(gameId), options, state, bots, random),
	view: (gameId, options, state, seat) =>
		viewCardGame(getCardGame(gameId), options, state, seat),
	nextStarter,
	waitingOn: cardsWaitingOn,
	outcome: (state) => ({
		finished: state.phase === "finished",
		winners: state.winners,
	}),
};
