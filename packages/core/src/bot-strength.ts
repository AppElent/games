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
