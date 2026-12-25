import { describe, expect, it } from "vitest";
import { applyBank, createBank, viewBank } from "../cards/bank";
import { getCardGame, resolvedRules } from "../cards/engine";
import {
	applyDiceAction,
	createDiceGame,
	DICE_GAMES,
	diceBotMove,
	viewDiceGame,
} from "../dice/engine";
import { mulberry32 } from "../random";
import { soundCues } from "../sound";
import { type SoundTable, tableSoundState } from "../table-sound";

function table(
	over: Omit<Partial<SoundTable>, "view"> & {
		view?: Partial<NonNullable<SoundTable["view"]>>;
	},
): SoundTable {
	return {
		status: "playing",
		you: 0,
		seats: [{ autopilot: false }, { autopilot: false }],
		...over,
		view: { turn: 1, round: 1, events: [], ...over.view },
	};
}

const cues = (
	before: SoundTable,
	after: SoundTable,
	kind: "cards" | "dice" = "cards",
) => soundCues(tableSoundState(before, kind), tableSoundState(after, kind));

describe("tableSoundState", () => {
	it("deals when a card game starts and at each new round", () => {
		expect(cues(table({ status: "lobby" }), table({}))).toContain("deal");
		expect(cues(table({}), table({ view: { round: 2 } }))).toContain("deal");
		expect(cues(table({}), table({ status: "finished" }))).not.toContain(
			"deal",
		);
	});

	it("deals a rematch, which starts again at round 1", () => {
		const finished = table({
			status: "finished",
			view: { round: 1, events: [{ seq: 9, type: "deal", round: 1 }] },
		});
		const rematch = table({
			view: { round: 1, events: [{ seq: 0, type: "deal", round: 1 }] },
		});
		expect(cues(finished, rematch)).toContain("deal");
	});

	it("sounds a rematch's first roll and round won", () => {
		const finished = (events: { seq: number; type: string }[]) =>
			table({ status: "finished", view: { round: 3, events } });
		// Liar's dice: the rematch throws round 1 again.
		expect(
			cues(
				finished([]),
				table({ view: { round: 1, yourDice: [1, 2, 3], events: [] } }),
				"dice",
			),
		).toContain("diceRoll");
		// A logged roll restarts at seq 0 below the old game's newest.
		expect(
			cues(
				finished([{ seq: 40, type: "roll" }]),
				table({ view: { events: [{ seq: 0, type: "roll" }] } }),
				"dice",
			),
		).toContain("diceRoll");
		expect(
			cues(
				finished([{ seq: 40, type: "roundEnd", winner: 0 } as never]),
				table({
					view: { events: [{ seq: 5, type: "roundEnd", winner: 0 } as never] },
				}),
			),
		).toContain("roundWon");
	});

	it("plays a card for each new play in the log", () => {
		const one = table({ view: { events: [{ seq: 4, type: "play" }] } });
		const two = table({
			view: {
				events: [
					{ seq: 4, type: "play" },
					{ seq: 5, type: "discard" },
				],
			},
		});
		expect(cues(one, two)).toEqual(["playCard"]);
		// The play scrolls out of the log: no sound.
		expect(
			cues(two, table({ view: { events: [{ seq: 30, type: "pass" }] } })),
		).toEqual([]);
	});

	it("says your turn when the turn reaches this seat, not on autopilot", () => {
		expect(cues(table({}), table({ view: { turn: 0 } }))).toEqual(["yourTurn"]);
		const autopilot = [{ autopilot: true }, { autopilot: false }];
		expect(
			cues(
				table({ seats: autopilot }),
				table({ seats: autopilot, view: { turn: 0 } }),
			),
		).toEqual([]);
	});

	it("wins a round and the game for this seat only", () => {
		const won = table({
			view: { events: [{ seq: 9, type: "roundEnd", winner: 0 }] },
		});
		const lost = table({
			view: { events: [{ seq: 9, type: "roundEnd", winner: 1 }] },
		});
		expect(cues(table({}), won)).toEqual(["roundWon"]);
		expect(cues(table({}), lost)).toEqual([]);
		expect(
			cues(table({}), table({ status: "finished", view: { winners: [0] } })),
		).toEqual(["gameWon"]);
		expect(
			cues(table({}), table({ status: "finished", view: { winners: [1] } })),
		).toEqual([]);
	});

	it("rolls dice from the log, or each round of liar's dice", () => {
		expect(
			cues(
				table({}),
				table({ view: { events: [{ seq: 2, type: "roll" }] } }),
				"dice",
			),
		).toEqual(["diceRoll"]);
		expect(
			cues(
				table({ view: { yourDice: [1] } }),
				table({ view: { round: 2, yourDice: [3] } }),
				"dice",
			),
		).toEqual(["diceRoll"]);
		expect(cues(table({ status: "lobby" }), table({}), "dice")).toEqual([]);
	});

	it("sounds the first roll of a real Yatzy, Tienduizend and Mexen game", () => {
		for (const id of ["yatzy", "tienduizend", "mexen"] as const) {
			const game = DICE_GAMES[id];
			const start = createDiceGame(game, [], 2, 0, () => 0.3);
			const move = diceBotMove(game, [], start, [0], () => 0.3);
			if (!move) throw new Error(`${id}: no first move`);
			const next = applyDiceAction(
				game,
				[],
				start,
				move.seat,
				move.action,
				() => 0.3,
			);
			const seen = (state: typeof start) =>
				table({
					view: viewDiceGame(game, [], state, 0) as SoundTable["view"] & {},
				});
			expect(cues(seen(start), seen(next), "dice"), id).toContain("diceRoll");
		}
	});

	it("counts the log's first event, seq 0", () => {
		expect(
			cues(
				table({}),
				table({ view: { events: [{ seq: 0, type: "roll" }] } }),
				"dice",
			),
		).toEqual(["diceRoll"]);
		expect(
			cues(table({}), table({ view: { events: [{ seq: 0, type: "play" }] } })),
		).toEqual(["playCard"]);
	});

	it("deals a bank game when the cards come, not when stakes open", () => {
		const round1 = [{ seq: 3, type: "deal", round: 1 }];
		const played = table({ view: { phase: "play", round: 1, events: round1 } });
		const staking = table({
			view: {
				phase: "stake",
				round: 2,
				turn: 0,
				events: [...round1, { seq: 9, type: "settle" }],
			},
		});
		const dealt = table({
			view: {
				phase: "play",
				round: 2,
				events: [...round1, { seq: 12, type: "deal", round: 2 }],
			},
		});
		expect(cues(played, staking)).toEqual([]);
		expect(cues(staking, dealt)).toEqual(["deal"]);
	});

	it("deals a real Eenentwintigen hand only once every stake is in", () => {
		const resolved = resolvedRules(getCardGame("eenentwintigen"), [], null);
		if (resolved.family !== "bank") throw new Error("bank");
		const rules = resolved.rules;
		const random = mulberry32(3);
		const seen = (
			state: ReturnType<typeof createBank>,
			status: SoundTable["status"] = "playing",
		) =>
			table({
				status,
				view: viewBank(rules, state, 0) as unknown as SoundTable["view"] & {},
			});
		let state = createBank(rules, 2, random);
		const lobby = seen(state, "lobby");
		const staking = seen(state);
		state = applyBank(rules, state, 1, { type: "stake", amount: 5 }, random);
		const oneIn = seen(state);
		state = applyBank(rules, state, 0, { type: "stake", amount: 1 }, random);
		const dealt = seen(state);
		expect(cues(lobby, staking)).toEqual([]);
		expect(cues(staking, oneIn)).toEqual([]);
		expect(cues(oneIn, dealt)).toContain("deal");
	});

	it("gives no turn while a phase waits on everyone", () => {
		for (const phase of ["stake", "passing", "roundOver", "handOver"]) {
			expect(
				cues(table({ view: { phase } }), table({ view: { phase, turn: 0 } })),
				phase,
			).toEqual([]);
		}
	});

	it("gives a spectator no turn or win", () => {
		expect(
			cues(
				table({ you: null }),
				table({
					you: null,
					status: "finished",
					view: { turn: 0, winners: [0] },
				}),
			),
		).toEqual([]);
	});
});
