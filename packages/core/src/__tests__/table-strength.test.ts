import { describe, expect, it } from "vitest";
import {
	houseRuleOptions,
	strengthOption,
	tableBotStrength,
	withBotStrength,
} from "../bot-strength";
import {
	CARD_BOT_STRENGTH_GAMES,
	CARD_ENGINE,
	CARD_GAME_IDS,
	getCardGame,
} from "../cards/engine";
import {
	DICE_BOT_STRENGTH_GAMES,
	DICE_ENGINE,
	DICE_GAME_IDS,
	getDiceGame,
} from "../dice/engine";
import { GameRuleError } from "../errors";
import { mulberry32 } from "../random";
import type { TableEngine } from "../table-engine";

const EASY = [strengthOption("easy")];
const HARD = [strengthOption("hard")];

type AnyEngine = TableEngine<unknown, unknown, unknown>;

/**
 * One seeded game with Hard bots in `hard` seats and Easy bots in the rest,
 * opened by `starter`. The table plays Hard; an Easy seat's move is asked for
 * again at Easy.
 */
function playGame(
	engine: AnyEngine,
	gameId: string,
	seats: number,
	hard: ReadonlySet<number>,
	starter: number,
	seed: number,
) {
	const random = mulberry32(seed);
	const everyone = Array.from({ length: seats }, (_, seat) => seat);
	let state = engine.create(gameId, HARD, seats, random, starter);
	for (let step = 0; step < 200_000; step++) {
		const outcome = engine.outcome(state);
		if (outcome.finished) return outcome.winners;
		const move = engine.bot(gameId, HARD, state, everyone, random);
		if (!move) throw new Error(`${gameId}: no bot move`);
		const played = hard.has(move.seat)
			? move
			: (engine.bot(gameId, EASY, state, [move.seat], random) ?? move);
		state = engine.apply(
			gameId,
			HARD,
			state,
			played.seat,
			played.action,
			random,
		);
	}
	throw new Error(`${gameId} game ${seed} did not end`);
}

/** P(X >= wins) for X ~ Binomial(trials, p): the one-sided p-value. */
function binomialTail(wins: number, trials: number, p: number) {
	let logChoose = 0;
	let total = 0;
	for (let k = 0; k <= trials; k++) {
		if (k > 0) logChoose += Math.log(trials - k + 1) - Math.log(k);
		if (k >= wins) {
			total += Math.exp(
				logChoose + k * Math.log(p) + (trials - k) * Math.log(1 - p),
			);
		}
	}
	return total;
}

/**
 * 500 seeded games; the Hard seats move round the table, and a Hard seat
 * opens every other game, so going first favours neither side. A game counts
 * when only Hard or only Easy seats won it; with no difference Hard would win
 * `hard seats / seats` of those.
 */
function hardAgainstEasy(engine: AnyEngine, gameId: string, seats: number) {
	const games = 500;
	// Klaverjassen seats partners opposite: Hard plays as one team.
	const hardCount = seats === 4 ? 2 : 1;
	let hardWins = 0;
	let easyWins = 0;
	let hardStarts = 0;
	for (let game = 0; game < games; game++) {
		const first = game % seats;
		const hard = new Set(
			hardCount === 2 ? [first % 2, (first % 2) + 2] : [first],
		);
		// The seat after a Hard seat is always Easy, also with Hard partners.
		const starter = game % 2 === 0 ? first : (first + 1) % seats;
		if (hard.has(starter)) hardStarts++;
		const winners = playGame(engine, gameId, seats, hard, starter, game + 1);
		const hardWon = winners.some((seat) => hard.has(seat));
		const easyWon = winners.some((seat) => !hard.has(seat));
		if (hardWon && !easyWon) hardWins++;
		if (easyWon && !hardWon) easyWins++;
	}
	const decided = hardWins + easyWins;
	return {
		games,
		hardStarts,
		hardWins,
		decided,
		p: binomialTail(hardWins, decided, hardCount / seats),
	};
}

const TABLES: Array<{ engine: AnyEngine; gameId: string; seats: number }> = [
	...CARD_BOT_STRENGTH_GAMES.map((gameId) => ({
		engine: CARD_ENGINE as AnyEngine,
		gameId,
		seats: Math.max(2, getCardGame(gameId).players.min),
	})),
	...DICE_BOT_STRENGTH_GAMES.map((gameId) => ({
		engine: DICE_ENGINE as AnyEngine,
		gameId,
		seats: Math.max(2, getDiceGame(gameId).players.min),
	})),
];

describe("table bot strength", () => {
	it("reads the strength from a table's options, Hard when it names none", () => {
		expect(tableBotStrength([])).toBe("hard");
		expect(tableBotStrength(["stacking", "strength:easy"])).toBe("easy");
		expect(withBotStrength(["stacking", "strength:easy"], "normal")).toEqual([
			"stacking",
			"strength:normal",
		]);
		expect(houseRuleOptions(["stacking", "strength:easy"])).toEqual([
			"stacking",
		]);
		expect(houseRuleOptions(["strength:easy"])).toEqual([]);
	});

	it("accepts one strength only at a game that offers it", () => {
		expect(CARD_ENGINE.normalizeOptions("pesten", ["strength:easy"])).toEqual([
			"strength:easy",
		]);
		for (const bad of [["strength:wild"], ["strength:easy", "strength:hard"]]) {
			expect(() => CARD_ENGINE.normalizeOptions("pesten", bad)).toThrow(
				GameRuleError,
			);
		}
		const without = [...CARD_GAME_IDS, ...DICE_GAME_IDS].filter(
			(id) =>
				!(CARD_BOT_STRENGTH_GAMES as readonly string[]).includes(id) &&
				!(DICE_BOT_STRENGTH_GAMES as readonly string[]).includes(id),
		);
		for (const id of without) {
			const engine = (CARD_GAME_IDS as readonly string[]).includes(id)
				? CARD_ENGINE
				: DICE_ENGINE;
			expect(() => engine.normalizeOptions(id, ["strength:easy"])).toThrow(
				GameRuleError,
			);
		}
	});

	it("plays a table without a strength exactly as a Hard one", () => {
		for (const { engine, gameId, seats } of TABLES) {
			const everyone = Array.from({ length: seats }, (_, seat) => seat);
			const one = mulberry32(3);
			const two = mulberry32(3);
			let plain = engine.create(gameId, [], seats, one, 0);
			let hard = engine.create(gameId, HARD, seats, two, 0);
			for (let step = 0; step < 60; step++) {
				if (engine.outcome(plain).finished) break;
				const a = engine.bot(gameId, [], plain, everyone, one);
				const b = engine.bot(gameId, HARD, hard, everyone, two);
				expect(b).toEqual(a);
				if (!a || !b) break;
				plain = engine.apply(gameId, [], plain, a.seat, a.action, one);
				hard = engine.apply(gameId, HARD, hard, b.seat, b.action, two);
			}
		}
	});

	it.each(TABLES)(
		"$gameId: Hard beats Easy over 500 seeded games (one-sided p < 0.05)",
		({ engine, gameId, seats }) => {
			const result = hardAgainstEasy(engine, gameId, seats);
			expect(result.hardStarts).toBe(result.games / 2);
			expect(
				result.p,
				`${gameId}: Hard won ${result.hardWins} of ${result.decided}`,
			).toBeLessThan(0.05);
		},
		120_000,
	);
});
