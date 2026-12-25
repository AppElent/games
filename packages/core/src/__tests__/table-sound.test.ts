import { describe, expect, it } from "vitest";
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
