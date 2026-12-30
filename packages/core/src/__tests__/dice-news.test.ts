import { describe, expect, it } from "vitest";
import type { DiceEvent } from "../dice/table";
import { biddingNewsSince, diceNewsSince } from "../dice/table-view";
import { en } from "../i18n/en";
import { fmt } from "../i18n/format";

const words = { dice: en.games.dice, fmt, locale: "en" };
const table = {
	seats: [
		{ botIndex: null, name: "Eric" },
		{ botIndex: 0, name: null },
	],
	you: 0,
};
const bot = en.games.dice.bots.bot0;

const roll = (seq: number, seat: number, dice: number[]): DiceEvent => ({
	seq,
	type: "roll",
	seat,
	dice,
	held: dice.map(() => false),
});
const score = (seq: number): DiceEvent => ({
	seq,
	type: "score",
	seat: 0,
	category: "chance",
	points: 20,
	bonus: 0,
});

describe("diceNewsSince", () => {
	const events = [
		roll(1, 0, [6, 5, 4, 3, 2]),
		score(2),
		roll(3, 1, [1, 1, 2, 3, 6]),
	];

	it("says your score and the computer's roll that land together, in order", () => {
		expect(diceNewsSince(words, table, events, 1)).toEqual({
			seq: 3,
			text: `You scored 20 in Chance. ${bot} rolled 1, 1, 2, 3, 6`,
		});
	});

	it("says only the latest move after a gap", () => {
		const later = [...events, roll(4, 1, [2, 2, 2, 3, 6])];
		expect(diceNewsSince(words, table, later.slice(2), 1)?.text).toBe(
			`${bot} rolled 2, 2, 2, 3, 6`,
		);
	});

	it("says only the latest move after a rematch restarts the count", () => {
		expect(
			diceNewsSince(words, table, [roll(1, 1, [4, 4, 4, 4, 4])], 40),
		).toEqual({ seq: 1, text: `${bot} rolled 4, 4, 4, 4, 4` });
	});

	it("says nothing again once everything is heard", () => {
		expect(diceNewsSince(words, table, events, 3)).toBeNull();
		expect(diceNewsSince(words, table, [], null)).toBeNull();
	});

	it("reads hot dice with the roll it brings, and skips the win", () => {
		const push: DiceEvent[] = [
			roll(1, 0, [1, 5, 1, 1, 5, 5]),
			{ seq: 2, type: "hotDice", seat: 0, points: 1500 },
			roll(3, 0, [2, 3, 4, 6, 6, 2]),
			{ seq: 4, type: "bust", seat: 0, dice: [2, 3, 4, 6, 6, 2], lost: 1500 },
			{ seq: 5, type: "win", seats: [1] },
		];
		expect(diceNewsSince(words, table, push, 1)?.text).toBe(
			"You got hot dice at 1,500, all six roll again. You rolled 2, 3, 4, 6, 6, 2. You bust and lost 1,500",
		);
	});

	it("says each Mexen event of a move once", () => {
		const mexen: DiceEvent[] = [
			roll(1, 1, [3, 1]),
			{ seq: 2, type: "mexenStand", seat: 1, dice: [3, 1], kind: "plain" },
			{
				seq: 3,
				type: "mexenLose",
				seat: 0,
				amount: 1,
				unit: "lives",
				out: false,
			},
		];
		const all = diceNewsSince(words, table, mexen, 0)?.text ?? "";
		const tail = diceNewsSince(words, table, mexen, 1)?.text ?? "";
		expect(all.startsWith(`${bot} rolled 3, 1. `)).toBe(true);
		expect(all.endsWith(tail)).toBe(true);
		expect(tail.split(". ")).toHaveLength(2);
	});
});

describe("biddingNewsSince", () => {
	const bidWords = { dice: en.games.dice, locale: "en" };
	const view = {
		phase: "playing" as const,
		yourDice: [2, 5, 6],
		events: [
			{ seq: 1, type: "bid", seat: 0, quantity: 3, face: 4 },
			{
				seq: 2,
				type: "call",
				seat: 1,
				call: "liar",
				bidder: 0,
				quantity: 3,
				face: 4,
				count: 2,
				losers: [0],
			},
			{ seq: 3, type: "bid", seat: 1, quantity: 2, face: 6 },
		] satisfies DiceEvent[],
	};

	it("says the call, your new cup and the computer's opening bid together", () => {
		const text = biddingNewsSince(bidWords, table, view, 1)?.text ?? "";
		expect(text).toMatch(
			new RegExp(
				`^You bid 3 dice showing 4\\. ${bot} called it a lie\\. There were 2\\. You lost a die\\. Your dice: 2, 5, 6\\. ${bot} bid 2 dice showing 6$`,
			),
		);
	});

	it("says only the latest bid after a gap", () => {
		expect(biddingNewsSince(bidWords, table, view, -5)?.text).toBe(
			`${bot} bid 2 dice showing 6`,
		);
	});
});
