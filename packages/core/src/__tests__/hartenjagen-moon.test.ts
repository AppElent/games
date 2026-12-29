import { describe, expect, it } from "vitest";
import type { BotStrength } from "../bot-strength";
import { CARD_GAMES } from "../cards/engine";
import {
	applyTricks,
	botTricksMove,
	choosePass,
	chooseTricksCard,
	createTricks,
	type TricksRules,
	type TricksState,
} from "../cards/tricks";
import { mulberry32 } from "../random";

// Core has no DOM or Node types; vitest runs it where `performance` exists.
const { performance } = globalThis as unknown as {
	performance: { now(): number };
};
const rules = CARD_GAMES.hartenjagen.rules as unknown as TricksRules;
const cards = (faces: string) => faces.split(" ").map((face) => `${face}#0`);

/** A deal under way with hands chosen by the test; nothing passed. */
function playing(
	hands: string[][],
	overrides: Partial<TricksState> = {},
): TricksState {
	return {
		...createTricks(rules, hands.length, mulberry32(1), 0),
		hands,
		phase: "playing",
		passDirection: "keep",
		events: [],
		...overrides,
	};
}

/** Plays the deal to its end; `strengths` sets each seat's bot. */
function playDeal(
	start: TricksState,
	strengths: readonly BotStrength[],
	seed = 1,
) {
	const random = mulberry32(seed);
	let state = start;
	let slowest = 0;
	while (state.phase !== "roundOver" && state.phase !== "finished") {
		let move = null;
		for (const [seat, strength] of strengths.entries()) {
			const begin = performance.now();
			move = botTricksMove(rules, state, [seat], random, strength);
			slowest = Math.max(slowest, performance.now() - begin);
			if (move) break;
		}
		if (!move) throw new Error(`bot stuck in ${state.phase}`);
		state = applyTricks(rules, state, move.seat, move.action, random);
	}
	return { state, slowest };
}

// Seat 0 holds the top hearts and spades; the two of clubs opens elsewhere.
const MOON_HAND = cards("HA HK HQ HJ H10 H9 SA SK SQ CA CK DA DK");
const OTHERS = [
	cards("C2 C3 C4 C5 D2 D3 D4 S2 S3 S4 H2 H3 H4"),
	cards("C6 C7 C8 C9 D5 D6 D7 S5 S6 S7 H5 H6 H7"),
	cards("C10 CJ CQ D8 D9 D10 DJ DQ S8 S9 S10 SJ H8"),
];

describe("shooting the moon", () => {
	it("a strong hand goes for every penalty card, and gets them", () => {
		const start = playing([MOON_HAND, ...OTHERS], { turn: 1 });
		const { state } = playDeal(start, ["hard", "easy", "easy", "easy"]);
		expect(state.moon).toBe(0);
		expect(state.scores.at(-1)).toEqual([0, 26, 26, 26]);
	});

	it("keeps its high cards back from the pass on a moon hand", () => {
		const hand = cards("HA HK HQ HJ H10 H9 SA SK SQ CA CK DA D2");
		expect(choosePass(rules, hand)).toEqual(cards("SQ HA HK"));
		expect(choosePass(rules, hand, true)).toEqual(cards("D2 H9 H10"));
		const passing: TricksState = {
			...playing([hand, ...OTHERS]),
			phase: "passing",
			passDirection: "left",
		};
		const passed = (strength: BotStrength) =>
			botTricksMove(rules, passing, [0], mulberry32(1), strength)?.action;
		expect(passed("easy")).toEqual({
			type: "passCards",
			cards: cards("SQ HA HK"),
		});
		expect(passed("normal")).toEqual({
			type: "passCards",
			cards: cards("D2 H9 H10"),
		});
	});

	it("wins tricks while going for it, and gives up once someone else takes a point", () => {
		const hands = [
			cards("CA C3 HA HK HQ HJ H10 SA SK SQ"),
			cards("C5 D2"),
			cards("C6 D3"),
			cards("C7 D4"),
		];
		const led = (taken: string[][]) =>
			playing(hands, {
				turn: 0,
				trick: [
					{ seat: 1, card: "C5#0" },
					{ seat: 2, card: "C6#0" },
					{ seat: 3, card: "C7#0" },
				],
				taken,
				tricksTaken: [3, 0, 0, 0],
				broken: true,
			});
		const clean = led([cards("D5 D6 D7 D8"), [], [], []]);
		expect(chooseTricksCard(rules, clean, 0, true)).toBe("CA#0");
		const spoiled = led([cards("D5 D6 D7"), cards("H2"), [], []]);
		expect(chooseTricksCard(rules, spoiled, 0, true)).toBe("C3#0");
		expect(chooseTricksCard(rules, clean, 0, false)).toBe("C3#0");
	});

	it("takes a heart to stop a player who holds every point late in the deal", () => {
		const state = playing(
			[
				cards("H9 H2 C3"),
				cards("HA D2"),
				cards("D5 D6 D7"),
				cards("D8 D9 D10"),
			],
			{
				turn: 0,
				trick: [{ seat: 1, card: "HK#0" }],
				taken: [[], cards("SQ H3 H4 H5 H6"), [], []],
				tricksTaken: [0, 10, 0, 0],
				broken: true,
			},
		);
		expect(chooseTricksCard(rules, state, 0, false)).toBe("H9#0");
		const low = playing(
			[
				cards("HQ H2 C3"),
				cards("HA D2"),
				cards("D5 D6 D7"),
				cards("D8 D9 D10"),
			],
			{
				turn: 0,
				trick: [{ seat: 1, card: "H8#0" }],
				taken: [[], cards("SQ H3 H4 H5 H6"), [], []],
				tricksTaken: [0, 10, 0, 0],
				broken: true,
			},
		);
		expect(chooseTricksCard(rules, low, 0, false)).toBe("H2#0");
		expect(chooseTricksCard(rules, low, 0, true)).toBe("HQ#0");
	});

	it("never feeds the shooter a point when it can't follow", () => {
		const state = playing(
			[
				cards("H9 SQ C3"),
				cards("D2 DA"),
				cards("D5 D6 D7"),
				cards("D8 D9 D10"),
			],
			{
				turn: 0,
				trick: [{ seat: 1, card: "DA#0" }],
				taken: [[], cards("H3 H4 H5 H6"), [], []],
				tricksTaken: [0, 10, 0, 0],
				broken: true,
			},
		);
		expect(chooseTricksCard(rules, state, 0, false)).toBe("SQ#0");
		expect(chooseTricksCard(rules, state, 0, true)).toBe("C3#0");
	});
});

describe("over a fixed set of deals", () => {
	const DEALS = 300;
	const deal = (seed: number, strength: BotStrength) =>
		playDeal(
			createTricks(rules, 4, mulberry32(seed), seed % 4),
			[strength, "easy", "easy", "easy"],
			seed,
		);

	it("shoots the moon now and then, scores no worse and stays quick", () => {
		let before = 0;
		let after = 0;
		let moons = 0;
		let slowest = 0;
		for (let seed = 1; seed <= DEALS; seed += 1) {
			before += deal(seed, "easy").state.scores.at(-1)?.[0] ?? 0;
			const bold = deal(seed, "hard");
			after += bold.state.scores.at(-1)?.[0] ?? 0;
			moons += bold.state.moon === 0 ? 1 : 0;
			slowest = Math.max(slowest, bold.slowest);
		}
		expect(moons).toBeGreaterThan(0);
		expect(moons / DEALS).toBeLessThan(0.1);
		expect(after).toBeLessThanOrEqual(before);
		// A move is a few array scans: far under a frame, even on a slow phone.
		expect(slowest).toBeLessThan(25);
	});
});
