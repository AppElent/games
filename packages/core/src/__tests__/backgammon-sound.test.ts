import { describe, expect, it } from "vitest";
import {
	newLocalMatch,
	reduceLocalMatch,
	restartLocalMatch,
} from "../backgammon-local";
import {
	localBackgammonSoundState,
	onlineBackgammonSoundState,
} from "../backgammon-sound";
import { soundCues } from "../sound";

const online = (over: {
	activeColor?: "white" | "black";
	phase?: string;
	winnerParticipantId?: string;
	rolls?: number;
}) => ({
	phase: over.phase ?? "playing",
	activeColor: over.activeColor ?? "white",
	whiteParticipantId: "me",
	blackParticipantId: "them",
	winnerParticipantId: over.winnerParticipantId,
});

const rows = (count: number) =>
	Array.from({ length: count }, () => ({ moveType: "roll" }));

describe("onlineBackgammonSoundState", () => {
	it("sounds every roll, the player's turn and their win", () => {
		const state = (activeColor: "white" | "black", rolls: number) =>
			onlineBackgammonSoundState(online({ activeColor }), rows(rolls), "me");
		expect(soundCues(state("white", 0), state("white", 1))).toEqual([
			"diceRoll",
		]);
		expect(soundCues(state("black", 1), state("white", 1))).toEqual([
			"yourTurn",
		]);
		const won = onlineBackgammonSoundState(
			online({ phase: "finished", winnerParticipantId: "me" }),
			rows(1),
			"me",
		);
		expect(soundCues(state("white", 1), won)).toEqual(["gameWon"]);
	});

	it("gives a spectator the rolls only", () => {
		expect(
			onlineBackgammonSoundState(online({}), rows(2), "someone else"),
		).toEqual({ rolls: 2 });
	});
});

describe("localBackgammonSoundState", () => {
	it("counts rolls and auto-rolls, not undos", () => {
		const start = newLocalMatch(0);
		const rolledOnce = reduceLocalMatch(
			start,
			{ type: "roll", dice: [3, 1] },
			1,
		);
		expect(rolledOnce.rolls).toBe(1);
		expect(
			soundCues(
				localBackgammonSoundState(start),
				localBackgammonSoundState(rolledOnce),
			),
		).toEqual(["diceRoll"]);
		const undone = reduceLocalMatch(rolledOnce, { type: "undo" }, 2);
		expect(undone.rolls).toBe(1);
		const restarted = restartLocalMatch(rolledOnce, 3, [6, 5]);
		expect(
			soundCues(
				localBackgammonSoundState(rolledOnce),
				localBackgammonSoundState(restarted),
			),
		).toEqual([]);
	});

	it("against the computer, sounds the player's turn", () => {
		const match = newLocalMatch(0, undefined, {
			color: "black",
			strength: "normal",
		});
		const theirs = {
			...match,
			state: { ...match.state, activeColor: "black" as const },
		};
		expect(
			soundCues(
				localBackgammonSoundState(theirs),
				localBackgammonSoundState(match),
			),
		).toEqual(["yourTurn"]);
	});
});
