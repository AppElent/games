/**
 * How well a computer player plays. Backgammon's computer and the card and
 * dice tables share the three levels; each game decides what a level means.
 */
import type { Rng } from "./random";

export const BOT_STRENGTHS = ["easy", "normal", "hard"] as const;
export type BotStrength = (typeof BOT_STRENGTHS)[number];

/** Hard is the bot every table played before strengths existed. */
export const DEFAULT_BOT_STRENGTH: BotStrength = "hard";

export function isBotStrength(value: unknown): value is BotStrength {
	return (BOT_STRENGTHS as readonly unknown[]).includes(value);
}

/**
 * How often a table bot swaps its pick for a random legal one. Hard never
 * does: it is the bot as it always played.
 */
const RANDOM_PICK_RATE: Record<BotStrength, number> = {
	easy: 0.5,
	normal: 0.2,
	hard: 0,
};

/**
 * Whether a bot at `strength` plays a random legal move this time. Draws from
 * `random` only below Hard, so a Hard bot uses the same random numbers as
 * before strengths existed.
 */
export function playsRandomMove(strength: BotStrength, random: Rng) {
	const rate = RANDOM_PICK_RATE[strength];
	return rate > 0 && random() < rate;
}

/**
 * The bot's own pick, or now and then (below Hard) a random one of `legal`.
 * `legal` must hold every move the bot could legally make at this point.
 */
export function pickAtStrength<T>(
	best: T,
	legal: readonly T[],
	strength: BotStrength,
	random: Rng,
): T {
	if (legal.length < 2 || !playsRandomMove(strength, random)) {
		return best;
	}
	return legal[Math.floor(random() * legal.length)];
}

/**
 * A table stores its bots' strength among its options, as `strength:<level>`
 * next to the house rules. A table without one plays at Hard, as before.
 */
const STRENGTH_PREFIX = "strength:";

export function strengthOption(strength: BotStrength) {
	return `${STRENGTH_PREFIX}${strength}`;
}

export function isStrengthOption(id: string) {
	return id.startsWith(STRENGTH_PREFIX);
}

/** A table's house rules: its options without the bots' strength. */
export function houseRuleOptions(options: readonly string[]): string[] {
	return options.filter((id) => !isStrengthOption(id));
}

/** The strength a table's options name, or Hard when they name none. */
export function tableBotStrength(options: readonly string[]): BotStrength {
	for (const id of options) {
		const level = id.slice(STRENGTH_PREFIX.length);
		if (isStrengthOption(id) && isBotStrength(level)) return level;
	}
	return DEFAULT_BOT_STRENGTH;
}

/** The options with `strength` in place of any strength they named. */
export function withBotStrength(
	options: readonly string[],
	strength: BotStrength,
): string[] {
	return [...houseRuleOptions(options), strengthOption(strength)];
}

/**
 * Splits a table's options into house rules and its strength; more than one
 * strength, or one that is not a level, is a client error (`null`).
 */
export function splitStrengthOption(
	options: readonly string[],
): { rules: string[]; strength: string[] } | null {
	const strength = options.filter(isStrengthOption);
	if (
		strength.length > 1 ||
		(strength.length === 1 &&
			!isBotStrength(strength[0].slice(STRENGTH_PREFIX.length)))
	) {
		return null;
	}
	return { rules: houseRuleOptions(options), strength };
}

/**
 * The bot's chosen move at `strength`: below Hard it now and then becomes
 * `wild(move)`, a random legal move of the same kind, when the family has one.
 */
export function moveAtStrength<Move>(
	move: Move | null,
	strength: BotStrength,
	random: Rng,
	wild: (move: Move) => Move | null,
): Move | null {
	if (!move || !playsRandomMove(strength, random)) return move;
	return wild(move) ?? move;
}

/** A random element of a non-empty list. */
export function randomOf<T>(items: readonly T[], random: Rng): T {
	return items[Math.floor(random() * items.length)];
}
