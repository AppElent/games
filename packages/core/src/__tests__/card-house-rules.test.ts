import { describe, expect, it } from "vitest";
import { settleHand } from "../cards/bank";
import {
	activeOptions,
	applyCardAction,
	botMove,
	type CardAction,
	type CardGameDefinition,
	type CardGameState,
	createCardGame,
	getCardGame,
	resolvedRules,
} from "../cards/engine";
import {
	arrangeHand,
	type GinRules,
	type GinState,
	oklahomaLimit,
	viewGin,
} from "../cards/gin";
import { buildMeld } from "../cards/melds";
import {
	discardPlan,
	everyMeld,
	type RummyRules,
	type RummyState,
} from "../cards/rummy";
import type { SheddingRules, SheddingState } from "../cards/shedding";
import {
	ginHint,
	ginKnockLimitNote,
	ginResultText,
	ginScoreBreakdown,
	ginTurn,
	ginTurnRules,
	houseRuleLabel,
	houseRuleSwitches,
	specialCardSwitch,
	specialCards,
} from "../cards/table-view";
import type { TricksState } from "../cards/tricks";
import { GameRuleError } from "../errors";
import { en } from "../i18n/en";
import { nl } from "../i18n/nl";
import { mulberry32 } from "../random";
import {
	initialHouseRules,
	normalizeHouseRules,
	toggleHouseRule,
} from "../table-engine";

const fmt = (template: string, params: Record<string, string | number>) =>
	template.replace(/\{(\w+)\}/g, (_, key: string) => String(params[key]));
const words = { cards: en.games.cards, fmt };
const countOf = (count: number, forms: { one: string; other: string }) =>
	(count === 1 ? forms.one : forms.other).replace("{count}", String(count));

function act<S extends CardGameState>(
	gameId: string,
	options: string[],
	state: S,
	seat: number,
	action: CardAction,
) {
	return applyCardAction(
		getCardGame(gameId),
		options,
		state,
		seat,
		action,
		mulberry32(3),
	) as S;
}

function dealt<S extends CardGameState>(
	gameId: string,
	options: string[],
	seats: number,
	overrides: Partial<S>,
): S {
	const state = createCardGame(
		getCardGame(gameId),
		options,
		seats,
		mulberry32(1),
	) as S;
	return { ...state, events: [], ...overrides };
}

const jokerenRules = getCardGame("jokeren").rules as RummyRules;

function codeOf(run: () => unknown) {
	try {
		run();
	} catch (caught) {
		expect(caught).toBeInstanceOf(GameRuleError);
		return (caught as GameRuleError).code;
	}
	throw new Error("expected a rule error");
}

/** Mau-Mau with seat 0 to play a nine on a nine, so only its power decides the next turn. */
function nineOnTable(seats: number, options: string[]) {
	const hands = [
		["S9#0", "DK#0", "HQ#0"],
		["C8#0", "DA#0"],
		["H10#0", "CQ#0"],
	].slice(0, seats);
	return dealt<SheddingState>("maumau", options, seats, {
		hands,
		stock: ["D8#0", "C10#0", "H8#0"],
		discard: ["H9#0"],
		turn: 0,
		direction: 1,
		pendingDraw: 0,
		activeSuit: null,
	});
}

describe("a house rule that needs a number of players", () => {
	const maumau = getCardGame("maumau");

	it("counts from that many players and is ignored below it", () => {
		const two = resolvedRules(maumau, ["nineReverses"], 2)
			.rules as SheddingRules;
		const three = resolvedRules(maumau, ["nineReverses"], 3)
			.rules as SheddingRules;
		expect(two.powers["9"]).toBeUndefined();
		expect(three.powers["9"]).toEqual({ kind: "reverse" });
		expect(activeOptions(maumau, ["nineReverses", "noStacking"], 2)).toEqual([
			"noStacking",
		]);
		expect(activeOptions(maumau, ["nineReverses"], null)).toEqual([
			"nineReverses",
		]);
	});

	it("is enforced in play from the table's own size", () => {
		const options = ["nineReverses"];
		const atThree = act("maumau", options, nineOnTable(3, options), 0, {
			type: "play",
			card: "S9#0",
		});
		expect(atThree.direction).toBe(-1);
		expect(atThree.turn).toBe(2);
		const atTwo = act("maumau", options, nineOnTable(2, options), 0, {
			type: "play",
			card: "S9#0",
		});
		expect(atTwo.direction).toBe(1);
		expect(atTwo.turn).toBe(1);
	});

	it("is accepted when a room opens, before anyone knows how many will join", () => {
		expect(normalizeHouseRules(maumau.options, ["nineReverses"])).toEqual([
			"nineReverses",
		]);
	});

	it("can be on by default, and still waits for enough players", () => {
		const fixture = {
			...maumau,
			options: maumau.options.map((option) =>
				option.id === "nineReverses" ? { ...option, on: true } : option,
			),
		} as CardGameDefinition;
		const chosen = initialHouseRules(fixture.options);
		expect(chosen).toEqual(["nineReverses"]);
		const nine = specialCards(words, fixture).find((card) => card.key === "9");
		if (!nine) throw new Error("Mau-Mau offers the nine");
		expect(specialCardSwitch(nine, chosen, 2)).toEqual({
			on: false,
			disabled: true,
		});
		expect(specialCardSwitch(nine, chosen, 4)).toEqual({
			on: true,
			disabled: false,
		});
		expect(
			(resolvedRules(fixture, chosen, 4).rules as SheddingRules).powers["9"],
		).toBeDefined();
		expect(
			(resolvedRules(fixture, chosen, 2).rules as SheddingRules).powers["9"],
		).toBeUndefined();
	});

	it("shows its player count on the setup screen and in the lobby", () => {
		const nine = specialCards(words, maumau).find((card) => card.key === "9");
		expect(nine).toMatchObject({
			option: "nineReverses",
			adds: true,
			minPlayers: 3,
			effect: "Play changes direction. Counts from 3 players.",
		});
		expect(specialCardSwitch(nine as never, [], null)).toEqual({
			on: false,
			disabled: false,
		});
		expect(houseRuleLabel(words, maumau, "nineReverses", 2)).toBe(
			"9 reverses (from 3 players)",
		);
		expect(houseRuleLabel(words, maumau, "nineReverses", 3)).toBe("9 reverses");
		expect(
			houseRuleLabel({ cards: nl.games.cards, fmt }, maumau, "nineReverses", 2),
		).toBe("9 keert om (vanaf 3 spelers)");
	});
});

describe("special-card switches", () => {
	it("Mau-Mau switches each of its cards like Pesten, plus the nine it can add", () => {
		const list = specialCards(words, getCardGame("maumau"));
		expect(list.map((card) => [card.key, card.option, card.adds])).toEqual([
			["7", "plain7", false],
			["8", "plain8", false],
			["J", "plainJ", false],
			["9", "nineReverses", true],
		]);
		const seven = list[0];
		expect(specialCardSwitch(seven, [], 2).on).toBe(true);
		expect(specialCardSwitch(seven, ["plain7"], 2).on).toBe(false);
	});

	it("keeps added and plain cards out of the general house rules", () => {
		const ids = houseRuleSwitches(words, getCardGame("maumau"), 2).map(
			(rule) => rule.id,
		);
		expect(ids).toEqual([
			"noStacking",
			"noLastCard",
			"mustPlay",
			"noPlayDrawn",
		]);
	});

	it("has text for every switch of every card game in both languages", () => {
		for (const id of [
			"pesten",
			"maumau",
			"jokeren",
			"eenentwintigen",
			"hartenjagen",
			"toepen",
			"klaverjassen",
			"boerenbridge",
			"gin-rummy",
		]) {
			const game = getCardGame(id);
			for (const cards of [en.games.cards, nl.games.cards]) {
				const text = cards.games[game.id].options as Record<
					string,
					{ label: string; hint: string } | undefined
				>;
				for (const option of game.options) {
					expect(text[option.id]?.label, `${id} ${option.id}`).toBeTruthy();
					expect(text[option.id]?.hint, `${id} ${option.id}`).toBeTruthy();
				}
			}
		}
	});
});

describe("shedding switches", () => {
	/** Seat 0 holds a four of spades that fits the five on the pile. */
	const fits = (gameId: string, options: string[]) =>
		dealt<SheddingState>(gameId, options, 3, {
			hands: [
				["S10#0", "HQ#0"],
				["DK#0", "C8#0"],
				["H8#0", "C10#0"],
			],
			stock: ["SA#0", "C9#0", "DQ#0"],
			discard: ["S9#0"],
			turn: 0,
			pendingDraw: 0,
			activeSuit: null,
		});

	it.each(["pesten", "maumau"])(
		"%s: play if you can refuses a draw while a card fits",
		(gameId) => {
			expect(
				act(gameId, [], fits(gameId, []), 0, { type: "draw" }).hands[0],
			).toHaveLength(3);
			expect(
				codeOf(() =>
					act(gameId, ["mustPlay"], fits(gameId, ["mustPlay"]), 0, {
						type: "draw",
					}),
				),
			).toBe("cardsMustPlay");
		},
	);

	it.each(["pesten", "maumau"])(
		"%s: a drawn card waits a turn under the house rule",
		(gameId) => {
			const stuck = (options: string[]) =>
				dealt<SheddingState>(gameId, options, 3, {
					hands: [
						["HQ#0", "DK#0"],
						["DA#0", "C8#0"],
						["H8#0", "C10#0"],
					],
					// The top of the stock fits the pile.
					stock: ["C9#0", "DQ#0", "SK#0"],
					discard: ["S9#0"],
					turn: 0,
					pendingDraw: 0,
					activeSuit: null,
				});
			const drew = act(gameId, [], stuck([]), 0, { type: "draw" });
			expect(drew.drawnCard).not.toBeNull();
			expect(drew.turn).toBe(0);
			const waits = act(gameId, ["noPlayDrawn"], stuck(["noPlayDrawn"]), 0, {
				type: "draw",
			});
			expect(waits.drawnCard).toBeNull();
			expect(waits.turn).toBe(1);
		},
	);
});

describe("jokeren: open with any meld", () => {
	const state = (options: string[]) =>
		dealt<RummyState>("jokeren", options, 2, {
			hands: [["S2#0", "S3#0", "S4#0", "C5#0", "D9#0"], ["D2#0"]],
			phase: "play",
			turn: 0,
		});
	const lay: CardAction = {
		type: "layDown",
		melds: [["S2#0", "S3#0", "S4#0"]],
	};

	it("lets a nine-point run open the table", () => {
		expect(codeOf(() => act("jokeren", [], state([]), 0, lay))).toBe(
			"cardsOpeningTooLow",
		);
		const opened = act(
			"jokeren",
			["openAnyMeld"],
			state(["openAnyMeld"]),
			0,
			lay,
		);
		expect(opened.opened[0]).toBe(true);
	});

	it("excludes opening at 40", () => {
		const game = getCardGame("jokeren");
		expect(toggleHouseRule(game.options, ["openAt40"], "openAnyMeld")).toEqual([
			"openAnyMeld",
		]);
		expect(
			codeOf(() =>
				normalizeHouseRules(game.options, ["openAt40", "openAnyMeld"]),
			),
		).toBe("cardsOptionsClash");
	});
});

describe("eenentwintigen: 21 in two pays double", () => {
	it("doubles a natural's points", () => {
		const game = getCardGame("eenentwintigen");
		const pays = (options: string[]) =>
			resolvedRules(game, options, 2).rules as { naturalPays: number };
		const natural = ["HA#0", "SK#0"];
		const bank = ["D10#0", "C9#0"];
		expect(settleHand(pays([]), natural, bank, 2)).toBe(3);
		expect(settleHand(pays(["naturalPaysDouble"]), natural, bank, 2)).toBe(4);
	});
});

describe("hartenjagen switches", () => {
	const midDeal = (options: string[], over: Partial<TricksState>) =>
		dealt<TricksState>("hartenjagen", options, 3, {
			phase: "playing",
			passDirection: "keep",
			turn: 0,
			trick: [],
			...over,
		});

	it("hearts may be led before they are broken", () => {
		const hands = [
			["H5#0", "D3#0"],
			["H6#0", "D9#0"],
			["H7#0", "D8#0"],
		];
		const state = (options: string[]) =>
			midDeal(options, { hands, tricksTaken: [1, 0, 0], broken: false });
		expect(
			codeOf(() =>
				act("hartenjagen", [], state([]), 0, { type: "play", card: "H5#0" }),
			),
		).toBe("cardsLeadNotBroken");
		const led = act(
			"hartenjagen",
			["heartsAnyTime"],
			state(["heartsAnyTime"]),
			0,
			{
				type: "play",
				card: "H5#0",
			},
		);
		expect(led.trick).toEqual([{ seat: 0, card: "H5#0" }]);
	});

	it("hearts any time excludes the queen breaking hearts", () => {
		const game = getCardGame("hartenjagen");
		expect(
			toggleHouseRule(game.options, ["queenBreaksHearts"], "heartsAnyTime"),
		).toEqual(["heartsAnyTime"]);
	});

	it("taking every point card without the moon rule costs the taker 26", () => {
		const hearts = [
			"2",
			"3",
			"4",
			"5",
			"6",
			"7",
			"8",
			"9",
			"10",
			"J",
			"Q",
			"K",
			"A",
		].map((rank) => `H${rank}#0`);
		const scored = (options: string[]) => {
			let state = midDeal(options, {
				hands: [["D5#9"], ["D6#9"], ["D7#9"]],
				taken: [[], [...hearts, "SQ#0"], []],
				scores: [],
				tricksTaken: [1, 1, 0],
				broken: true,
			});
			for (let seat = 0; seat < 3; seat += 1) {
				state = act("hartenjagen", options, state, seat, {
					type: "play",
					card: `D${seat + 5}#9`,
				});
			}
			return state;
		};
		expect(scored([]).scores.at(-1)).toEqual([26, 0, 26]);
		expect(scored(["noMoon"]).scores.at(-1)).toEqual([0, 26, 0]);
		expect(scored(["noMoon"]).moon).toBeNull();
	});

	describe("no points on the first trick", () => {
		const on = ["cleanFirstTrick"];
		// Seat 1 has no clubs after the two of clubs is led.
		const firstTrick = (options: string[], hand: string[], taken = 0) =>
			midDeal(options, {
				hands: [["C5#0"], hand, ["C9#0", "D9#0"]],
				trick: [{ seat: 0, card: "C2#0" }],
				turn: 1,
				tricksTaken: [taken, 0, 0],
				broken: false,
			});
		const legal = (state: TricksState) =>
			state.hands[1].filter((card) => {
				try {
					act("hartenjagen", on, state, 1, { type: "play", card });
					return true;
				} catch {
					return false;
				}
			});
		const mixed = ["H4#0", "SQ#0", "D5#0", "S3#0"];

		it("holds back hearts and the queen of spades for a void seat on trick one", () => {
			expect(legal(firstTrick(on, mixed))).toEqual(["D5#0", "S3#0"]);
			expect(
				codeOf(() =>
					act("hartenjagen", on, firstTrick(on, mixed), 1, {
						type: "play",
						card: "SQ#0",
					}),
				),
			).toBe("cardsNoPointsFirstTrick");
		});

		it("lets a hand of only point cards play one", () => {
			const points = ["H4#0", "SQ#0", "HK#0"];
			expect(legal(firstTrick(on, points))).toEqual(points);
		});

		it("lets the jack of diamonds through, as it is worth less than nothing", () => {
			const options = [...on, "jackOfDiamonds"];
			const state = firstTrick(options, ["H4#0", "DJ#0"]);
			const played = act("hartenjagen", options, state, 1, {
				type: "play",
				card: "DJ#0",
			});
			expect(played.trick.at(-1)).toEqual({ seat: 1, card: "DJ#0" });
			expect(
				codeOf(() =>
					act("hartenjagen", options, state, 1, { type: "play", card: "H4#0" }),
				),
			).toBe("cardsNoPointsFirstTrick");
		});

		it("is gone from the second trick on", () => {
			expect(legal(firstTrick(on, mixed, 1))).toEqual(mixed);
		});

		it("changes nothing without the switch", () => {
			const played = act("hartenjagen", [], firstTrick([], mixed), 1, {
				type: "play",
				card: "SQ#0",
			});
			expect(played.trick.at(-1)).toEqual({ seat: 1, card: "SQ#0" });
		});

		it("keeps the computer to it", () => {
			const game = getCardGame("hartenjagen");
			for (let seed = 1; seed <= 20; seed += 1) {
				const move = botMove(
					game,
					on,
					firstTrick(on, mixed),
					[1],
					mulberry32(seed),
				);
				const action = move?.action;
				if (action?.type !== "play") throw new Error("the bot should play");
				expect(["D5#0", "S3#0"]).toContain(action.card);
			}
		});

		it("is offered as an off-by-default switch", () => {
			const game = getCardGame("hartenjagen");
			expect(initialHouseRules(game.options)).not.toContain("cleanFirstTrick");
			expect(
				houseRuleSwitches(words, game, 3).map((option) => option.id),
			).toContain("cleanFirstTrick");
		});
	});
});

describe("klaverjassen: no roem", () => {
	it("gives no roem for a run, and no pit bonus", () => {
		const state = (options: string[]) =>
			dealt<TricksState>("klaverjassen", options, 4, {
				phase: "playing",
				trump: "H",
				maker: 0,
				hands: [["C7#0"], ["C8#0"], ["C9#0"], ["S7#0", "D7#0"]],
				trick: [
					{ seat: 0, card: "S9#0" },
					{ seat: 1, card: "S10#0" },
					{ seat: 2, card: "SJ#0" },
				],
				turn: 3,
			});
		const play: CardAction = { type: "play", card: "S7#0" };
		expect(act("klaverjassen", [], state([]), 3, play).roem).toEqual([
			0, 20, 0, 0,
		]);
		const plain = act("klaverjassen", ["noRoem"], state(["noRoem"]), 3, play);
		expect(plain.roem ?? [0, 0, 0, 0]).toEqual([0, 0, 0, 0]);
		expect(plain.lastTrick?.roem).toBeUndefined();
		expect(
			resolvedRules(getCardGame("klaverjassen"), ["noRoem"], 4).rules,
		).toMatchObject({ roem: false, pitBonus: 0 });
	});
});

describe("boerenbridge: no trump", () => {
	it("turns no card up, so no suit is trump", () => {
		const game = getCardGame("boerenbridge");
		const withTrump = createCardGame(game, [], 5, mulberry32(4)) as TricksState;
		expect(withTrump.trump).not.toBeNull();
		const without = createCardGame(
			game,
			["noTrump"],
			5,
			mulberry32(4),
		) as TricksState;
		expect(without.trump).toBeNull();
		expect(without.turnedUp).toBeNull();
	});
});

describe("gin rummy: straight gin", () => {
	const ids = (faces: string) => faces.split(" ").map((face) => `${face}#0`);
	const state = (options: string[], hand: string) =>
		dealt<GinState>("gin-rummy", options, 2, {
			hands: [ids(hand), ids("S5 H8 DQ C3 C4 HK SK DK C7 H2")],
			discard: ids("C5"),
			turn: 0,
			phase: "play",
		});
	// Three runs and a two of clubs: two points of deadwood after the king goes.
	const twoDeadwood = "S2 S3 S4 H5 H6 H7 D8 D9 D10 C2 CK";
	const knock: CardAction = { type: "knock", card: "CK#0" };

	it("refuses a knock with deadwood, and still allows gin", () => {
		expect(act("gin-rummy", [], state([], twoDeadwood), 0, knock).phase).toBe(
			"layoff",
		);
		expect(
			codeOf(() =>
				act(
					"gin-rummy",
					["straightGin"],
					state(["straightGin"], twoDeadwood),
					0,
					knock,
				),
			),
		).toBe("cardsGinOnly");
		const gin = act(
			"gin-rummy",
			["straightGin"],
			state(["straightGin"], "S2 S3 S4 H5 H6 H7 D8 D9 D10 DJ CK"),
			0,
			knock,
		);
		expect(gin.knock).toEqual({ seat: 0, gin: true });
	});

	it("keeps the computer from knocking with deadwood", () => {
		const game = getCardGame("gin-rummy");
		const move = (options: string[]) =>
			botMove(game, options, state(options, twoDeadwood), [0], mulberry32(1))
				?.action.type;
		expect(move([])).toBe("knock");
		expect(move(["straightGin"])).toBe("discard");
	});
});

describe("jokeren: out in one go counts double", () => {
	// Seat 0 holds three melds worth 30+ and one card to discard.
	const hand = [
		"SJ#0",
		"SQ#0",
		"SK#0",
		"H7#0",
		"D7#0",
		"C7#0",
		"D2#0",
		"D3#0",
		"D4#0",
		"C9#0",
	];
	const state = (options: string[], over: Partial<RummyState> = {}) =>
		dealt<RummyState>("jokeren", options, 2, {
			hands: [hand, ["H2#0", "H5#0"]],
			phase: "play",
			turn: 0,
			turnsPlayed: 4,
			...over,
		});
	const goOut = (options: string[], start: RummyState) => {
		const laid = act("jokeren", options, start, 0, {
			type: "layDown",
			melds: [
				["SJ#0", "SQ#0", "SK#0"],
				["H7#0", "D7#0", "C7#0"],
				["D2#0", "D3#0", "D4#0"],
			],
		});
		return act("jokeren", options, laid, 0, { type: "discard", card: "C9#0" });
	};

	it("doubles the others' penalty points", () => {
		const doubled = goOut(["outInOne"], state(["outInOne"]));
		expect(doubled.scores).toEqual([[0, 14]]);
		expect(doubled.roundMultiplier).toBe(2);
		expect(doubled.events.at(-1)).toMatchObject({
			type: "roundEnd",
			winner: 0,
			inOne: true,
		});
	});

	it("plays as before without the switch", () => {
		const plain = goOut([], state([]));
		expect(plain.scores).toEqual([[0, 7]]);
		expect(plain.roundMultiplier).toBe(1);
		expect(plain.events.at(-1)).not.toHaveProperty("inOne");
	});

	it("does not double for a player who opened on an earlier turn", () => {
		const earlier = state(["outInOne"], {
			opened: [true, false],
			openedThisTurn: false,
		});
		expect(goOut(["outInOne"], earlier).scores).toEqual([[0, 7]]);
	});
});

describe("jokeren: the discard must be used", () => {
	const options = ["discardMustBeUsed"];
	const state = (hands: string[][], over: Partial<RummyState> = {}) =>
		dealt<RummyState>("jokeren", options, 2, {
			hands,
			discard: ["SK#0"],
			phase: "draw",
			turn: 0,
			turnsPlayed: 4,
			...over,
		});

	it("refuses the discard when it can't go into a meld this turn", () => {
		const start = state([["H2#0", "C5#0", "D9#0", "S4#0"], ["D2#0"]]);
		expect(
			codeOf(() => act("jokeren", options, start, 0, { type: "takeDiscard" })),
		).toBe("cardsDiscardMustBeUsed");
		// Without the switch the same take is fine.
		const plain = dealt<RummyState>("jokeren", [], 2, {
			...start,
			events: [],
		});
		expect(act("jokeren", [], plain, 0, { type: "takeDiscard" }).phase).toBe(
			"play",
		);
	});

	it("refuses a take that can't reach the opening points", () => {
		// S2-S3-S4 is a run, but only 9 points towards the 30 to open.
		const start = state([["S2#0", "S3#0", "H2#0", "C5#0"], ["D2#0"]], {
			discard: ["S4#0"],
		});
		expect(
			codeOf(() => act("jokeren", options, start, 0, { type: "takeDiscard" })),
		).toBe("cardsDiscardMustBeUsed");
		const enough = state(
			[["S2#0", "S3#0", "H9#0", "C9#0", "D9#0", "C5#0"], ["D2#0"]],
			{ discard: ["S4#0"] },
		);
		expect(
			act("jokeren", options, enough, 0, { type: "takeDiscard" }).phase,
		).toBe("play");
	});

	it("blocks discarding until the card is laid", () => {
		const start = state([
			["SQ#0", "SJ#0", "H9#0", "C9#0", "D9#0", "C5#0"],
			["D2#0"],
		]);
		const took = act("jokeren", options, start, 0, { type: "takeDiscard" });
		expect(
			codeOf(() =>
				act("jokeren", options, took, 0, { type: "discard", card: "C5#0" }),
			),
		).toBe("cardsUseDiscardFirst");
		const laid = act("jokeren", options, took, 0, {
			type: "layDown",
			melds: [["SJ#0", "SQ#0", "SK#0"]],
		});
		expect(laid.opened[0]).toBe(true);
		expect(
			act("jokeren", options, laid, 0, { type: "discard", card: "C5#0" }).turn,
		).toBe(1);
	});

	it("allows other melds first, but not ones that strand the card", () => {
		const start = state(
			[
				["SQ#0", "HQ#0", "DQ#0", "SJ#0", "H9#0", "C9#0", "D9#0", "C5#0"],
				["D2#0"],
			],
			{ opened: [true, false] },
		);
		const took = act("jokeren", options, start, 0, { type: "takeDiscard" });
		const nines = act("jokeren", options, took, 0, {
			type: "layDown",
			melds: [["H9#0", "C9#0", "D9#0"]],
		});
		expect(nines.melds).toHaveLength(1);
		expect(
			codeOf(() =>
				act("jokeren", options, nines, 0, {
					type: "layDown",
					melds: [["SQ#0", "HQ#0", "DQ#0"]],
				}),
			),
		).toBe("cardsKeepDiscardUsable");
	});

	it("lets the card be laid after opening from the hand", () => {
		const run = buildMeld(["S10#0", "SJ#0", "SQ#0"], jokerenRules);
		if (!run) throw new Error("run");
		const start = state([["HQ#0", "DQ#0", "CQ#0", "C5#0", "H2#0"], ["D2#0"]], {
			melds: [{ ...run, id: 1 }],
		});
		const took = act("jokeren", options, start, 0, { type: "takeDiscard" });
		const opened = act("jokeren", options, took, 0, {
			type: "layDown",
			melds: [["HQ#0", "DQ#0", "CQ#0"]],
		});
		const laid = act("jokeren", options, opened, 0, {
			type: "layDown",
			additions: [{ meldId: 1, cards: ["SK#0"] }],
		});
		expect(
			act("jokeren", options, laid, 0, { type: "discard", card: "C5#0" }).turn,
		).toBe(1);
	});

	it("takes a three of a four, and a run built on with two cards", () => {
		const opened = { opened: [true, false] };
		const sevens = state([["S7#0", "D7#0", "C7#0"], ["D2#0"]], {
			...opened,
			discard: ["H7#0"],
		});
		const took = act("jokeren", options, sevens, 0, { type: "takeDiscard" });
		const laid = act("jokeren", options, took, 0, {
			type: "layDown",
			melds: [["H7#0", "S7#0", "D7#0"]],
		});
		expect(
			act("jokeren", options, laid, 0, { type: "discard", card: "C7#0" })
				.roundWinner,
		).toBe(0);
		const run = buildMeld(["S9#0", "S10#0", "SJ#0"], jokerenRules);
		if (!run) throw new Error("run");
		const gap = state([["SQ#0", "C5#0", "H2#0"], ["D2#0"]], {
			...opened,
			melds: [{ ...run, id: 1 }],
		});
		expect(act("jokeren", options, gap, 0, { type: "takeDiscard" }).phase).toBe(
			"play",
		);
	});

	it("lets a joker that was taken come back and go out", () => {
		const start = state([["SJ#0", "SQ#0", "SK#0"], ["D2#0"]], {
			opened: [true, false],
			discard: ["JK#0"],
		});
		const took = act("jokeren", options, start, 0, { type: "takeDiscard" });
		const laid = act("jokeren", options, took, 0, {
			type: "layDown",
			melds: [["SJ#0", "SQ#0", "JK#0"]],
		});
		const swapped = act("jokeren", options, laid, 0, {
			type: "layDown",
			swaps: [{ meldId: laid.melds[0].id, card: "SK#0" }],
		});
		expect(swapped.hands[0]).toEqual(["JK#0"]);
		expect(
			act("jokeren", options, swapped, 0, { type: "discard", card: "JK#0" })
				.roundWinner,
		).toBe(0);
	});

	it("refuses an unopened player a card only the table could take", () => {
		const run = buildMeld(["S10#0", "SJ#0", "SQ#0"], jokerenRules);
		if (!run) throw new Error("run");
		const anyMeld = ["discardMustBeUsed", "openAnyMeld"];
		const start = dealt<RummyState>("jokeren", anyMeld, 2, {
			hands: [["H2#0", "C5#0", "D9#0"], ["D2#0"]],
			discard: ["SK#0"],
			melds: [{ ...run, id: 1 }],
			phase: "draw",
			turn: 0,
			turnsPlayed: 4,
		});
		expect(
			codeOf(() => act("jokeren", anyMeld, start, 0, { type: "takeDiscard" })),
		).toBe("cardsDiscardMustBeUsed");
	});

	it("lets an opened player take a card that extends a meld on the table", () => {
		const run = buildMeld(["S10#0", "SJ#0", "SQ#0"], jokerenRules);
		if (!run) throw new Error("run");
		const over = { opened: [true, false], melds: [{ ...run, id: 1 }] };
		const fits = state([["H2#0", "C5#0", "D9#0"], ["D2#0"]], over);
		const took = act("jokeren", options, fits, 0, { type: "takeDiscard" });
		const laid = act("jokeren", options, took, 0, {
			type: "layDown",
			additions: [{ meldId: 1, cards: ["SK#0"] }],
		});
		expect(laid.melds[0].cards).toContain("SK#0");
		const misfit = state([["H2#0", "C5#0", "D9#0"], ["D2#0"]], {
			...over,
			discard: ["H8#0"],
		});
		expect(
			codeOf(() => act("jokeren", options, misfit, 0, { type: "takeDiscard" })),
		).toBe("cardsDiscardMustBeUsed");
	});

	it("takes a card any legal meld can use, jokers and high aces too", () => {
		const ace = state([["SQ#0", "SK#0", "S5#0", "H2#0", "C3#0"], ["D2#0"]], {
			discard: ["SA#0"],
		});
		const took = act("jokeren", options, ace, 0, { type: "takeDiscard" });
		expect(
			act("jokeren", options, took, 0, {
				type: "layDown",
				melds: [["SQ#0", "SK#0", "SA#0"]],
			}).opened[0],
		).toBe(true);
		const joker = state([["SK#0", "HK#0", "DK#0", "H2#0", "C5#0"], ["D2#0"]], {
			discard: ["JK#0"],
		});
		expect(
			act("jokeren", options, joker, 0, { type: "takeDiscard" }).phase,
		).toBe("play");
	});

	it("keeps back the queen a table run needs when opening", () => {
		const run = buildMeld(["S9#0", "S10#0", "SJ#0"], jokerenRules);
		if (!run) throw new Error("run");
		const start = state(
			[["SQ#0", "HQ#0", "DQ#0", "CQ#0", "H2#0", "C5#0"], ["D2#0"]],
			{ melds: [{ ...run, id: 1 }], nextMeldId: 2 },
		);
		const took = act("jokeren", options, start, 0, { type: "takeDiscard" });
		const laid = act("jokeren", options, took, 0, {
			type: "layDown",
			melds: [["HQ#0", "DQ#0", "CQ#0"]],
			additions: [{ meldId: 1, cards: ["SQ#0", "SK#0"] }],
		});
		expect(laid.hands[0]).toEqual(["H2#0", "C5#0"]);
	});

	it("opens with both copies of a run to lay the card on the table", () => {
		const run = buildMeld(["D10#0", "DJ#0", "DQ#0"], jokerenRules);
		if (!run) throw new Error("run");
		const start = state(
			[["S7#0", "S8#0", "S9#0", "S7#1", "S8#1", "S9#1", "C2#0"], ["D2#0"]],
			{ melds: [{ ...run, id: 1 }], nextMeldId: 2, discard: ["DK#0"] },
		);
		expect(
			act("jokeren", options, start, 0, { type: "takeDiscard" }).phase,
		).toBe("play");
	});

	it("autopilot finishes a turn the player left with the card in hand", () => {
		const run = buildMeld(["S10#0", "SJ#0", "SQ#0"], jokerenRules);
		if (!run) throw new Error("run");
		const game = getCardGame("jokeren");
		const start = state([["HQ#0", "DQ#0", "CQ#0", "C5#0", "H2#0"], ["D2#0"]], {
			melds: [{ ...run, id: 1 }],
			nextMeldId: 2,
		});
		const took = act("jokeren", options, start, 0, { type: "takeDiscard" });
		let table = act("jokeren", options, took, 0, {
			type: "layDown",
			melds: [["HQ#0", "DQ#0", "CQ#0"]],
		});
		for (let step = 0; step < 3 && table.turn === 0; step += 1) {
			const move = botMove(game, options, table, [0]);
			if (!move) throw new Error("bot stalled");
			table = act("jokeren", options, table, 0, move.action);
		}
		expect(table.turn).toBe(1);
		expect(table.melds[0].cards).toContain("SK#0");
	});

	it("bots go out in one go with the taken card on the table", () => {
		const both = ["discardMustBeUsed", "outInOne"];
		const game = getCardGame("jokeren");
		const run = buildMeld(["S10#0", "SJ#0", "SQ#0"], jokerenRules);
		if (!run) throw new Error("run");
		let table = dealt<RummyState>("jokeren", both, 2, {
			hands: [
				[
					"H2#0",
					"H3#0",
					"H4#0",
					"D8#0",
					"S8#0",
					"H8#0",
					"C5#0",
					"C6#0",
					"C7#0",
					"D10#0",
					"DJ#0",
					"DQ#0",
					"C2#0",
				],
				["H5#0", "H6#0"],
			],
			melds: [{ ...run, id: 1 }],
			nextMeldId: 2,
			opened: [false, true],
			discard: ["SK#0"],
			phase: "draw",
			turn: 0,
			turnsPlayed: 2,
		});
		for (let step = 0; step < 4 && table.phase !== "roundOver"; step += 1) {
			const move = botMove(game, both, table, [0], mulberry32(5));
			if (!move) throw new Error("bot stalled");
			table = act("jokeren", both, table, 0, move.action);
		}
		expect(table.phase).toBe("roundOver");
		expect(table.roundMultiplier).toBe(2);
	});

	it("cannot be on with stock only", () => {
		const game = getCardGame("jokeren");
		expect(
			toggleHouseRule(game.options, ["stockOnly"], "discardMustBeUsed"),
		).toEqual(["discardMustBeUsed"]);
		expect(
			codeOf(() =>
				normalizeHouseRules(game.options, ["stockOnly", "discardMustBeUsed"]),
			),
		).toBe("cardsOptionsClash");
	});

	it("bots on autopilot lay the card they took", () => {
		const start = state([
			["SQ#0", "SJ#0", "H9#0", "C9#0", "D9#0", "C5#0"],
			["D2#0"],
		]);
		const draw = botMove(getCardGame("jokeren"), options, start, [0]);
		expect(draw?.action).toEqual({ type: "takeDiscard" });
		const took = act("jokeren", options, start, 0, { type: "takeDiscard" });
		const lay = botMove(getCardGame("jokeren"), options, took, [0]);
		expect(lay?.action.type).toBe("layDown");
		const laid = act("jokeren", options, took, 0, lay?.action as CardAction);
		expect(laid.hands[0]).not.toContain("SK#0");
	});

	it("bots still go out in one go for the double", () => {
		const both = ["discardMustBeUsed", "outInOne"];
		const game = getCardGame("jokeren");
		let table = dealt<RummyState>("jokeren", both, 2, {
			hands: [
				[
					"SJ#0",
					"SQ#0",
					"S7#0",
					"D7#0",
					"C7#0",
					"D2#0",
					"D3#0",
					"D4#0",
					"C9#0",
					"C10#0",
					"CJ#0",
					"CQ#0",
					"H2#0",
				],
				["H5#0", "H6#0"],
			],
			discard: ["SK#0"],
			phase: "draw",
			turn: 0,
			turnsPlayed: 2,
		});
		for (let step = 0; step < 4 && table.phase !== "roundOver"; step += 1) {
			const move = botMove(game, both, table, [0], mulberry32(5));
			if (!move) throw new Error("bot stalled");
			table = act("jokeren", both, table, 0, move.action);
		}
		expect(table.phase).toBe("roundOver");
		expect(table.roundMultiplier).toBe(2);
		expect(table.scores).toEqual([[0, 22]]);
	});
});

describe("jokeren: rare legal lines the planner finds", () => {
	const options = ["discardMustBeUsed"];
	const both = ["discardMustBeUsed", "outInOne"];
	const game = getCardGame("jokeren");
	const meld = (cards: string[], id: number) => {
		const shape = buildMeld(cards, jokerenRules);
		if (!shape) throw new Error(`not a meld: ${cards.join(" ")}`);
		return { ...shape, id };
	};
	const state = (
		opts: string[],
		hand: string[],
		over: Partial<RummyState> = {},
	) =>
		dealt<RummyState>("jokeren", opts, 2, {
			hands: [hand, ["H5#0", "H6#0"]],
			phase: "draw",
			turn: 0,
			turnsPlayed: 4,
			...over,
		});
	/** Lets the bot play seat 0's turn until it ends. */
	const botTurn = (opts: string[], start: RummyState, seed = 5) => {
		let table = start;
		for (let step = 0; step < 6 && table.turn === 0; step += 1) {
			if (table.phase === "roundOver" || table.phase === "finished") break;
			const move = botMove(game, opts, table, [0], mulberry32(seed));
			if (!move) throw new Error("bot stalled");
			table = act("jokeren", opts, table, 0, move.action);
		}
		return table;
	};
	// The hand from "bots go out in one go": four melds, a spare C2, and the
	// spade king on the pile for the S10-SQ run on the table.
	const outHand = [
		"H2#0",
		"H3#0",
		"H4#0",
		"D8#0",
		"S8#0",
		"H8#0",
		"C5#0",
		"C6#0",
		"C7#0",
		"D10#0",
		"DJ#0",
		"DQ#0",
		"C2#0",
	];

	it("opens with a high-ace run that a lone card in the suit hides (1)", () => {
		const opts = ["discardMustBeUsed", "openAt40"];
		const start = state(
			opts,
			[
				"S2#0",
				"S3#0",
				"HQ#0",
				"HK#0",
				"HA#0",
				"H5#0",
				"D8#0",
				"DJ#0",
				"C7#0",
				"C10#0",
				"SA#0",
				"D4#0",
				"C3#0",
			],
			{ discard: ["S4#0"] },
		);
		const took = act("jokeren", opts, start, 0, { type: "takeDiscard" });
		const laid = act("jokeren", opts, took, 0, {
			type: "layDown",
			melds: [
				["S2#0", "S3#0", "S4#0"],
				["HQ#0", "HK#0", "HA#0"],
			],
		});
		expect(laid.opened[0]).toBe(true);
	});

	it("takes a card a swap with another held card makes room for (2)", () => {
		const start = state(options, ["HQ#0", "D7#0", "C3#0"], {
			opened: [true, false],
			melds: [meld(["HJ#0", "JK#0", "HK#0"], 1)],
			nextMeldId: 2,
			discard: ["S7#0"],
		});
		const took = act("jokeren", options, start, 0, { type: "takeDiscard" });
		const swapped = act("jokeren", options, took, 0, {
			type: "layDown",
			swaps: [{ meldId: 1, card: "HQ#0" }],
		});
		const laid = act("jokeren", options, swapped, 0, {
			type: "layDown",
			melds: [["D7#0", "S7#0", "JK#0"]],
		});
		expect(
			act("jokeren", options, laid, 0, { type: "discard", card: "C3#0" })
				.roundWinner,
		).toBe(0);
		expect(botTurn(options, start).roundWinner).toBe(0);
	});

	it("bots take the discard to go out double with only that rule on (3)", () => {
		const opts = ["outInOne"];
		const start = state(opts, outHand, {
			melds: [meld(["S10#0", "SJ#0", "SQ#0"], 1)],
			nextMeldId: 2,
			opened: [false, true],
			discard: ["SK#0"],
			turnsPlayed: 2,
		});
		expect(botMove(game, opts, start, [0], mulberry32(5))?.action).toEqual({
			type: "takeDiscard",
		});
		const end = botTurn(opts, start);
		expect(end.phase).toBe("roundOver");
		expect(end.roundMultiplier).toBe(2);
		expect(end.scores).toEqual([[0, 22]]);
	});

	it("bots go out by extending a run rather than swapping a joker (4)", () => {
		const start = state(both, outHand, {
			melds: [
				meld(["S10#0", "SJ#0", "SQ#0"], 1),
				meld(["HK#0", "DK#0", "JK#0"], 2),
			],
			nextMeldId: 3,
			opened: [false, true],
			discard: ["SK#0"],
			turnsPlayed: 2,
		});
		const end = botTurn(both, start);
		expect(end.phase).toBe("roundOver");
		expect(end.roundMultiplier).toBe(2);
		expect(end.scores).toEqual([[0, 22]]);
	});

	it("goes out on the joker a swap with the taken card frees (5)", () => {
		const start = state(options, ["HQ#0", "DQ#0", "CQ#0"], {
			melds: [meld(["SJ#0", "SQ#0", "JK#0"], 1)],
			nextMeldId: 2,
			discard: ["SK#0"],
		});
		const took = act("jokeren", options, start, 0, { type: "takeDiscard" });
		const laid = act("jokeren", options, took, 0, {
			type: "layDown",
			melds: [["HQ#0", "DQ#0", "CQ#0"]],
			swaps: [{ meldId: 1, card: "SK#0" }],
		});
		expect(laid.hands[0]).toEqual(["JK#0"]);
		expect(
			act("jokeren", options, laid, 0, { type: "discard", card: "JK#0" })
				.roundWinner,
		).toBe(0);
		expect(botTurn(options, start).roundWinner).toBe(0);
		expect(botTurn(both, { ...start }).roundMultiplier).toBe(2);
	});

	it.each([{ opts: ["outInOne"] }, { opts: both }])(
		"bots give back the joker the swap really frees, $opts",
		({ opts }) => {
			const start = state(
				opts,
				[
					"HJ#0",
					"HK#0",
					"HA#0",
					"H5#0",
					"JK#0",
					"JK#1",
					"D2#0",
					"D3#0",
					"D4#0",
					"D5#0",
					"C9#0",
					"C10#0",
					"CJ#0",
					"CQ#0",
				],
				{
					melds: [
						meld(["S4#0", "S5#0", "S6#0"], 1),
						meld(["D10#0", "H10#0", "S10#0"], 2),
					],
					nextMeldId: 3,
					opened: [false, true],
					discard: ["S8#0"],
				},
			);
			const end = botTurn(opts, start);
			expect(end.turn === 1 || end.phase === "roundOver").toBe(true);
		},
	);

	it("opens with both copies of a high-ace run", () => {
		const opts = ["discardMustBeUsed", "openAt40"];
		const start = state(
			opts,
			[
				"HQ#0",
				"HK#0",
				"HA#0",
				"HQ#1",
				"HK#1",
				"HA#1",
				"H5#0",
				"D2#0",
				"D4#0",
				"D8#0",
				"C3#0",
				"C10#0",
				"CJ#0",
			],
			{
				melds: [
					meld(["S4#0", "S5#0", "S6#0"], 1),
					meld(["H9#0", "D9#0", "C9#0"], 2),
				],
				nextMeldId: 3,
				discard: ["S7#0"],
			},
		);
		const took = act("jokeren", opts, start, 0, { type: "takeDiscard" });
		const laid = act("jokeren", opts, took, 0, {
			type: "layDown",
			melds: [
				["HQ#0", "HK#0", "HA#0"],
				["HQ#1", "HK#1", "HA#1"],
			],
			additions: [{ meldId: 1, cards: ["S7#0"] }],
		});
		expect(laid.opened[0]).toBe(true);
	});

	it("opens and swaps in one lay-down to use the card next", () => {
		const start = state(
			options,
			[
				"D10#0",
				"DJ#0",
				"DQ#0",
				"HQ#0",
				"D7#0",
				"C3#0",
				"H2#0",
				"H5#0",
				"H8#0",
				"D4#0",
				"C8#0",
				"C10#0",
				"SA#0",
			],
			{
				melds: [meld(["HJ#0", "JK#0", "HK#0"], 1)],
				nextMeldId: 2,
				discard: ["S7#0"],
			},
		);
		const took = act("jokeren", options, start, 0, { type: "takeDiscard" });
		const opened = act("jokeren", options, took, 0, {
			type: "layDown",
			melds: [["D10#0", "DJ#0", "DQ#0"]],
			swaps: [{ meldId: 1, card: "HQ#0" }],
		});
		const laid = act("jokeren", options, opened, 0, {
			type: "layDown",
			melds: [["D7#0", "S7#0", "JK#0"]],
		});
		expect(laid.discardUsed).toBe(true);
		expect(botTurn(options, start).turn).toBe(1);
	});

	it("bots keep the taken card off the last spot when going out", () => {
		const start = state(both, outHand, {
			melds: [
				meld(["S10#0", "SJ#0", "SQ#0"], 1),
				meld(["H2#1", "D2#0", "S2#0"], 2),
			],
			nextMeldId: 3,
			opened: [false, true],
			discard: ["SK#0"],
			turnsPlayed: 2,
		});
		const end = botTurn(both, start);
		expect(end.phase).toBe("roundOver");
		expect(end.roundMultiplier).toBe(2);
	});

	it("opens with a joker standing in for a card a second run needs", () => {
		const opts = ["discardMustBeUsed", "openAt40"];
		const start = state(
			opts,
			[
				"H6#0",
				"H6#1",
				"H7#0",
				"H8#0",
				"H8#1",
				"C2#0",
				"C2#1",
				"D4#0",
				"D4#1",
				"S10#0",
				"S10#1",
				"CK#0",
				"CK#1",
			],
			{ discard: ["JK#0"] },
		);
		const took = act("jokeren", opts, start, 0, { type: "takeDiscard" });
		const laid = act("jokeren", opts, took, 0, {
			type: "layDown",
			melds: [
				["H6#0", "H7#0", "H8#0"],
				["H6#1", "JK#0", "H8#1"],
			],
		});
		expect(laid.opened[0]).toBe(true);
	});

	it("bots lay the taken copy of a card and discard the other", () => {
		const start = state(
			both,
			[
				"H2#0",
				"H3#0",
				"H4#0",
				"S8#0",
				"D8#0",
				"H8#0",
				"C5#0",
				"C6#0",
				"C7#0",
				"D10#0",
				"DJ#0",
				"DQ#0",
				"DK#0",
			],
			{ discard: ["H2#1"], turnsPlayed: 2 },
		);
		const end = botTurn(both, start);
		expect(end.phase).toBe("roundOver");
		expect(end.roundMultiplier).toBe(2);
	});

	it("takes a card two preparatory swaps make a run for", () => {
		const start = state(options, ["HQ#0", "DQ#0", "S10#0", "C2#0"], {
			opened: [true, false],
			melds: [
				meld(["HJ#0", "JK#0", "HK#0"], 1),
				meld(["DJ#0", "JK#1", "DK#0"], 2),
			],
			nextMeldId: 3,
			discard: ["S7#0"],
		});
		expect(botTurn(options, start).roundWinner).toBe(0);
	});

	it("opens, then makes two swaps to lay the card it took (APP-2350)", () => {
		const start = state(
			options,
			[
				"C2#0",
				"C2#1",
				"H4#0",
				"H4#1",
				"D6#0",
				"D6#1",
				"S10#0",
				"HQ#0",
				"DQ#0",
				"CK#0",
				"CJ#0",
				"CQ#0",
				"C8#0",
			],
			{
				melds: [
					meld(["HJ#0", "JK#0", "HK#0"], 1),
					meld(["DJ#0", "JK#1", "DK#0"], 2),
				],
				nextMeldId: 3,
				discard: ["S7#0"],
			},
		);
		const took = act("jokeren", options, start, 0, { type: "takeDiscard" });
		expect(discardPlan(jokerenRules, took, 0, took.hands[0], "S7#0")).toEqual({
			melds: [["CJ#0", "CQ#0", "CK#0"]],
			swaps: [{ meldId: 1, card: "HQ#0" }],
		});
		const opened = act("jokeren", options, took, 0, {
			type: "layDown",
			melds: [["CJ#0", "CQ#0", "CK#0"]],
			swaps: [{ meldId: 1, card: "HQ#0" }],
		});
		expect(
			discardPlan(jokerenRules, opened, 0, opened.hands[0], "S7#0"),
		).toEqual({ swaps: [{ meldId: 2, card: "DQ#0" }] });
		const swapped = act("jokeren", options, opened, 0, {
			type: "layDown",
			swaps: [{ meldId: 2, card: "DQ#0" }],
		});
		const laid = act("jokeren", options, swapped, 0, {
			type: "layDown",
			melds: [["S7#0", "JK#0", "JK#1", "S10#0"]],
		});
		expect(laid.discardUsed).toBe(true);
		expect(botMove(game, options, start, [0], mulberry32(5))?.action).toEqual({
			type: "takeDiscard",
		});
		const end = botTurn(options, start);
		expect(end.turn).toBe(1);
		expect(
			end.melds.some(
				(laid) => laid.cards.includes("S7#0") && laid.cards.includes("S10#0"),
			),
		).toBe(true);
	});

	it("lists runs where two spare jokers stand in for real cards (APP-2350)", () => {
		// Either joker will do, so they are compared by face.
		const faces = (hand: string[]) =>
			everyMeld(hand, jokerenRules).map((shape) =>
				shape.cards.join(" ").replace(/JK#\d/g, "JK"),
			);
		const listed = faces(["H3#0", "H4#0", "H5#0", "H6#0", "JK#0", "JK#1"]);
		expect(listed).toContain("H3#0 JK JK H6#0");
		expect(listed).toContain("H3#0 JK H5#0 JK");
		// A run keeps the two real cards a meld needs.
		expect(faces(["H3#0", "H4#0", "JK#0", "JK#1"])).not.toContain("H3#0 JK JK");
	});

	it("goes out in one go with a run of two jokers between two sets (APP-2350)", () => {
		// Both sets need their two real cards, so only H3 JK JK H6 leaves the
		// hearts free for them.
		const opts = ["discardMustBeUsed", "openAt40", "outInOne"];
		const start = state(
			opts,
			[
				"H3#0",
				"H4#0",
				"H5#0",
				"H6#0",
				"JK#0",
				"JK#1",
				"JK#2",
				"JK#3",
				"D5#0",
				"C9#0",
				"C10#0",
				"CJ#0",
				"SK#0",
			],
			{ discard: ["S4#0"], turnsPlayed: 2 },
		);
		expect(botMove(game, opts, start, [0], mulberry32(5))?.action).toEqual({
			type: "takeDiscard",
		});
		const end = botTurn(opts, start);
		expect(end.phase).toBe("roundOver");
		expect(end.roundWinner).toBe(0);
		expect(end.roundMultiplier).toBe(2);
	});

	it("refuses a take within the test time budget after a full search (APP-2350)", () => {
		// Four jokers, two of them on the table where held cards could swap
		// them, and no legal line: every opening and swap order is tried.
		const start = state(
			options,
			[
				"JK#0",
				"JK#1",
				"S8#1",
				"S4#1",
				"D8#0",
				"D7#1",
				"S6#0",
				"C8#0",
				"C6#0",
				"D4#1",
				"S6#1",
				"S7#1",
				"D6#0",
			],
			{
				melds: [
					meld(["H4#1", "H5#1", "H6#1"], 1),
					meld(["C6#1", "C7#1", "JK#3"], 2),
					meld(["D5#1", "D6#1", "JK#2"], 3),
				],
				nextMeldId: 4,
				discard: ["H5#0"],
			},
		);
		const hand = [...start.hands[0], "H5#0"];
		expect(discardPlan(jokerenRules, start, 0, hand, "H5#0")).toBeNull();
		expect(() =>
			act("jokeren", options, start, 0, { type: "takeDiscard" }),
		).toThrow();
	});

	it("takes a card a preparatory swap makes a run for (6)", () => {
		const start = state(options, ["S8#0", "H9#0", "C2#0"], {
			opened: [true, false],
			melds: [meld(["D9#0", "C9#0", "JK#0"], 1)],
			nextMeldId: 2,
			discard: ["S7#0"],
		});
		const took = act("jokeren", options, start, 0, { type: "takeDiscard" });
		const swapped = act("jokeren", options, took, 0, {
			type: "layDown",
			swaps: [{ meldId: 1, card: "H9#0" }],
		});
		const laid = act("jokeren", options, swapped, 0, {
			type: "layDown",
			melds: [["S7#0", "S8#0", "JK#0"]],
		});
		expect(
			act("jokeren", options, laid, 0, { type: "discard", card: "C2#0" })
				.roundWinner,
		).toBe(0);
		expect(botTurn(options, start).roundWinner).toBe(0);
	});
});

describe("gin rummy: oklahoma", () => {
	const ids = (faces: string) => faces.split(" ").map((face) => `${face}#0`);
	const game = getCardGame("gin-rummy");
	const rules = resolvedRules(game, ["oklahoma"], 2).rules as GinRules;
	const state = (knockLimit: number, hand: string) =>
		dealt<GinState>("gin-rummy", ["oklahoma"], 2, {
			hands: [ids(hand), ids("S5 H8 DQ C3 C4 HK SK DK C7 H2")],
			discard: ids("C5"),
			turn: 0,
			phase: "play",
			knockLimit,
		});
	const twoDeadwood = "S2 S3 S4 H5 H6 H7 D8 D9 D10 C2 CK";
	const knock: CardAction = { type: "knock", card: "CK#0" };

	it("takes the knock limit from the upcard: its points, gin only on an ace", () => {
		expect(oklahomaLimit("D4#0", rules)).toBe(4);
		expect(oklahomaLimit("H10#0", rules)).toBe(10);
		expect(oklahomaLimit("SK#0", rules)).toBe(10);
		expect(oklahomaLimit("CA#0", rules)).toBe(0);
		for (const seed of [1, 2, 3, 4, 5, 6]) {
			const hand = createCardGame(
				game,
				["oklahoma"],
				2,
				mulberry32(seed),
			) as GinState;
			expect(hand.knockLimit).toBe(oklahomaLimit(hand.discard[0], rules));
		}
	});

	it("leaves the knock limit alone without the switch", () => {
		const plain = createCardGame(game, [], 2, mulberry32(1)) as GinState;
		expect(plain.knockLimit).toBeUndefined();
		expect(viewGin(rules, plain, 0).knockLimit).toBeNull();
	});

	it("allows a knock within this hand's limit and refuses one over it", () => {
		expect(
			act("gin-rummy", ["oklahoma"], state(4, twoDeadwood), 0, knock).phase,
		).toBe("layoff");
		expect(
			codeOf(() =>
				act("gin-rummy", ["oklahoma"], state(1, twoDeadwood), 0, knock),
			),
		).toBe("cardsKnockTooHigh");
	});

	it("allows only gin under an ace", () => {
		expect(
			codeOf(() =>
				act("gin-rummy", ["oklahoma"], state(0, twoDeadwood), 0, knock),
			),
		).toBe("cardsGinOnly");
		const gin = act(
			"gin-rummy",
			["oklahoma"],
			state(0, "S2 S3 S4 H5 H6 H7 D8 D9 D10 DJ CK"),
			0,
			knock,
		);
		expect(gin.knock).toEqual({ seat: 0, gin: true });
	});

	it("keeps the computer within this hand's limit", () => {
		const move = (limit: number) =>
			botMove(game, ["oklahoma"], state(limit, twoDeadwood), [0], mulberry32(1))
				?.action.type;
		expect(move(4)).toBe("knock");
		expect(move(1)).toBe("discard");
		expect(move(0)).toBe("discard");
	});

	it("shows no limit for a view from a server before Oklahoma", () => {
		const { knockLimit: _dropped, ...legacy } = viewGin(
			rules,
			state(4, twoDeadwood),
			0,
		);
		expect(ginKnockLimitNote(legacy as never, words)).toBeNull();
	});

	it("tells the table this hand's limit", () => {
		const view = (limit: number) =>
			viewGin(rules, state(limit, twoDeadwood), 0);
		expect(ginKnockLimitNote(view(4), words)).toBe(
			"This hand: knock at 4 or less",
		);
		expect(ginKnockLimitNote(view(0), words)).toBe(
			"Ace up: gin only this hand",
		);
		const turn = (limit: number) =>
			ginTurn({ view: view(limit), rules, you: 0, selected: ["CK#0"] });
		expect(turn(4).canKnock).toBe(true);
		expect(turn(1).canKnock).toBe(false);
		expect(ginTurnRules(rules, en.games.cards.rules.gin, fmt)).toContain(
			en.games.cards.rules.gin.oklahoma,
		);
	});

	it("keeps the upcard's limit through an upcard pass", () => {
		const options = ["oklahoma", "upcardPass"];
		for (const seed of [1, 2, 3]) {
			let hand = createCardGame(game, options, 2, mulberry32(seed)) as GinState;
			const limit = oklahomaLimit(hand.discard[0], rules);
			expect(hand.phase).toBe("upcard");
			expect(hand.knockLimit).toBe(limit);
			hand = act("gin-rummy", options, hand, hand.turn, { type: "passUpcard" });
			hand = act("gin-rummy", options, hand, hand.turn, { type: "passUpcard" });
			expect(hand.phase).toBe("draw");
			expect(viewGin(rules, hand, 0).knockLimit).toBe(limit);
		}
	});

	it("checks chosen melds against this hand's limit", () => {
		const chosen: CardAction = {
			type: "knock",
			card: "CK#0",
			melds: [ids("S2 S3 S4"), ids("H5 H6 H7"), ids("D8 D9 D10")],
		};
		expect(
			act("gin-rummy", ["oklahoma"], state(4, twoDeadwood), 0, chosen).phase,
		).toBe("layoff");
		expect(
			codeOf(() =>
				act("gin-rummy", ["oklahoma"], state(1, twoDeadwood), 0, chosen),
			),
		).toBe("cardsKnockTooHigh");
	});

	it("offers only meld choices within this hand's limit", () => {
		const hand = "H2 H3 H4 H5 S7 S8 S9 S10 SJ DA CK";
		const choices = ginTurn({
			view: viewGin(rules, state(4, hand), 0),
			rules,
			you: 0,
			selected: ["CK#0"],
		}).arrangements;
		expect(choices.length).toBeGreaterThan(1);
		for (const choice of choices) {
			expect(choice.points).toBeLessThanOrEqual(4);
		}
	});

	it("cannot be on together with straight gin", () => {
		expect(toggleHouseRule(game.options, ["straightGin"], "oklahoma")).toEqual([
			"oklahoma",
		]);
		expect(
			codeOf(() =>
				normalizeHouseRules(game.options, ["straightGin", "oklahoma"]),
			),
		).toBe("cardsOptionsClash");
	});
});

describe("gin rummy: big gin", () => {
	const ids = (faces: string) => faces.split(" ").map((face) => `${face}#0`);
	const game = getCardGame("gin-rummy");
	const rules = resolvedRules(game, ["bigGin"], 2).rules as GinRules;
	const opponent = "S5 H8 DQ C3 C4 HK SK DK C7 H2";
	const state = (options: string[], hand: string) =>
		dealt<GinState>("gin-rummy", options, 2, {
			hands: [ids(hand), ids(opponent)],
			discard: ids("C5"),
			turn: 0,
			phase: "play",
		});
	const eleven = "S2 S3 S4 H4 H5 H6 H7 D8 D9 D10 DJ";
	const bigGin: CardAction = { type: "bigGin" };

	it("goes out without a discard and scores the bigger bonus", () => {
		const out = act(
			"gin-rummy",
			["bigGin"],
			state(["bigGin"], eleven),
			0,
			bigGin,
		);
		const defence = arrangeHand(ids(opponent), rules).points;
		expect(out.knock).toEqual({ seat: 0, gin: true, big: true });
		expect(out.discard).toEqual(ids("C5"));
		// Kind stays "gin" with a flag, so builds from before big gin still read it.
		expect(out.result).toMatchObject({
			kind: "gin",
			big: true,
			winner: 0,
			points: defence + 31,
		});
		expect(out.events.at(-1)).toMatchObject({
			type: "handEnd",
			kind: "gin",
			big: true,
		});
		const table = {
			you: 0,
			seats: [
				{ botIndex: null, name: "Eric" },
				{ botIndex: 0, name: null },
			],
		};
		expect(
			ginResultText(
				out.result as NonNullable<GinState["result"]>,
				{ ...words, countOf },
				table as never,
			),
		).toBe(`You go big gin and score ${defence + 31} points`);
		expect(
			ginScoreBreakdown(out.result as NonNullable<GinState["result"]>, {
				...words,
				countOf,
			}),
		).toBe(`${defence} deadwood + 31 big gin bonus = ${defence + 31} points`);
	});

	it("breaks a plain gin down and leaves knocks alone", () => {
		const ws = { ...words, countOf };
		const base = { winner: 1, deadwood: [12, 0], points: 37 };
		expect(ginScoreBreakdown({ ...base, kind: "gin" }, ws)).toBe(
			"12 deadwood + 25 gin bonus = 37 points",
		);
		expect(ginScoreBreakdown({ ...base, kind: "knock" }, ws)).toBeNull();
		expect(
			ginScoreBreakdown({ ...base, kind: "void", winner: null }, ws),
		).toBeNull();
	});

	it("is refused without the switch or with deadwood", () => {
		expect(
			codeOf(() => act("gin-rummy", [], state([], eleven), 0, bigGin)),
		).toBe("cardsNoBigGin");
		expect(
			codeOf(() =>
				act(
					"gin-rummy",
					["bigGin"],
					state(["bigGin"], "S2 S3 S4 H5 H6 H7 D8 D9 D10 C2 CK"),
					0,
					bigGin,
				),
			),
		).toBe("cardsNotBigGin");
	});

	it("has the computer take the discard that completes big gin", () => {
		const drawing = dealt<GinState>("gin-rummy", ["bigGin"], 2, {
			hands: [ids("S2 S3 S4 H4 H5 H6 H7 D8 D9 D10"), ids(opponent)],
			discard: ids("DJ"),
			turn: 0,
			phase: "draw",
		});
		expect(
			botMove(game, ["bigGin"], drawing, [0], mulberry32(1))?.action.type,
		).toBe("takeDiscard");
	});

	it("leaves a passed upcard for the stock, even for big gin", () => {
		const options = ["bigGin", "upcardPass"];
		const passed = dealt<GinState>("gin-rummy", options, 2, {
			hands: [ids("S2 S3 S4 H4 H5 H6 H7 D8 D9 D10"), ids(opponent)],
			discard: ids("DJ"),
			turn: 0,
			phase: "draw",
			upcardPassed: [0, 1],
		});
		expect(
			botMove(game, options, passed, [0], mulberry32(1))?.action.type,
		).toBe("drawStock");
		const offered = { ...passed, phase: "upcard" as const, upcardPassed: [] };
		expect(
			botMove(game, options, offered, [0], mulberry32(1))?.action.type,
		).toBe("takeDiscard");
	});

	it("lets the computer take big gin", () => {
		expect(
			botMove(game, ["bigGin"], state(["bigGin"], eleven), [0], mulberry32(1))
				?.action,
		).toEqual(bigGin);
		expect(
			botMove(game, [], state([], eleven), [0], mulberry32(1))?.action.type,
		).toBe("knock");
	});

	it("offers big gin on the table and says so", () => {
		const view = viewGin(rules, state(["bigGin"], eleven), 0);
		const turn = ginTurn({ view, rules, you: 0, selected: [] });
		expect(turn.canBigGin).toBe(true);
		expect(
			ginHint(turn, view, {
				...words,
				serverErrors: en.serverErrors,
				knocker: "",
			}),
		).toBe(en.games.cards.gin.bigGinHint);
		expect(ginTurnRules(rules, en.games.cards.rules.gin, fmt)).toContain(
			fmt(en.games.cards.rules.gin.bigGin, { bonus: 31 }),
		);
	});
});
