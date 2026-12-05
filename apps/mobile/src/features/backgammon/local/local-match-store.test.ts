import {
	createInitialBackgammonState,
	withBackgammonDice,
} from "@arcadeclub/core/backgammon";
import {
	COMPUTER_COLOR,
	DEFAULT_BACKGAMMON_OPTIONS,
	isLocalMatchInProgress,
	type LocalMatch,
	newLocalMatch,
} from "@arcadeclub/core/backgammon-local";
import {
	readText,
	STORAGE_KEYS,
	writeText,
} from "../../../storage/local-store";
import {
	clearLocalMatch,
	playHomeListsMatch,
	readLocalMatch,
	resumableItems,
	startComputerMatch,
	startNewLocalMatch,
	writeLocalMatch,
} from "./local-match-store";

const fresh = newLocalMatch(1);
const rolled: LocalMatch = {
	...fresh,
	state: withBackgammonDice(fresh.state, [3, 4]),
};
const moved: LocalMatch = { ...fresh, history: [fresh.state] };
const won: LocalMatch = {
	...moved,
	state: { ...fresh.state, off: { white: 15, black: 0 } },
};

const againstComputer = (match: LocalMatch): LocalMatch => ({
	...match,
	computer: { color: COMPUTER_COLOR, strength: "easy" },
});

describe("local match store", () => {
	beforeEach(() => {
		clearLocalMatch("local");
		clearLocalMatch("computer");
	});

	it("persists the match", () => {
		const match = newLocalMatch(1);
		writeLocalMatch(match);
		expect(readLocalMatch()).toEqual(match);
		clearLocalMatch();
		expect(readLocalMatch()).toBeNull();
	});

	it("keeps the exact bytes it wrote", () => {
		writeLocalMatch(moved);
		expect(readText(STORAGE_KEYS.backgammonLocal)).toBe(JSON.stringify(moved));
	});

	it.each<[string, unknown]>([
		["bad JSON", "{not json"],
		["no state", JSON.stringify({ history: [], future: [] })],
		[
			"a board with no counters",
			JSON.stringify({
				...fresh,
				state: { ...fresh.state, off: undefined },
			}),
		],
		[
			"no dice",
			JSON.stringify({ ...fresh, state: { ...fresh.state, dice: 3 } }),
		],
		["no timestamp", JSON.stringify({ ...fresh, updatedAt: undefined })],
	])("reads %s as no match", (_name, raw) => {
		writeText(STORAGE_KEYS.backgammonLocal, raw as string);
		expect(readLocalMatch()).toBeNull();
		expect(resumableItems()).toEqual([]);
	});

	it("starts a new match on the default options", () => {
		writeLocalMatch({
			...moved,
			options: { ...DEFAULT_BACKGAMMON_OPTIONS, showNumbers: true },
		});
		startNewLocalMatch();
		const match = readLocalMatch();
		expect(match?.history).toEqual([]);
		expect(match?.state).toEqual(createInitialBackgammonState());
		expect(match?.options).toEqual(DEFAULT_BACKGAMMON_OPTIONS);
	});

	describe("what counts as worth continuing", () => {
		it("differs between the hub and the Play tab after a roll with no move", () => {
			expect(isLocalMatchInProgress(rolled)).toBe(true);
			expect(playHomeListsMatch(rolled)).toBe(false);
		});

		it("agrees on a fresh, a played and a won match", () => {
			expect([
				isLocalMatchInProgress(fresh),
				playHomeListsMatch(fresh),
			]).toEqual([false, false]);
			expect([
				isLocalMatchInProgress(moved),
				playHomeListsMatch(moved),
			]).toEqual([true, true]);
			expect([isLocalMatchInProgress(won), playHomeListsMatch(won)]).toEqual([
				false,
				false,
			]);
		});
	});

	it("offers a played match to resume, removing it deletes the match", () => {
		writeLocalMatch(rolled);
		expect(resumableItems()).toEqual([]);
		writeLocalMatch(moved);
		const [item] = resumableItems();
		expect(item).toMatchObject({
			id: "backgammon:local",
			gameType: "backgammon",
			href: "/backgammon/local",
			updatedAt: 1,
		});
		item.remove();
		expect(readLocalMatch()).toBeNull();
	});

	describe("the match against the computer", () => {
		it("keeps its own save, apart from pass-and-play", () => {
			writeLocalMatch(moved);
			startComputerMatch("hard");
			const computer = readLocalMatch("computer");
			expect(computer?.computer).toEqual({
				color: COMPUTER_COLOR,
				strength: "hard",
			});
			expect(readLocalMatch("local")).toEqual(moved);
			expect(readText(STORAGE_KEYS.backgammonComputer)).toBe(
				JSON.stringify(computer),
			);
		});

		it("never reads one kind of match from the other's save", () => {
			writeText(
				STORAGE_KEYS.backgammonLocal,
				JSON.stringify(againstComputer(moved)),
			);
			writeText(STORAGE_KEYS.backgammonComputer, JSON.stringify(moved));
			expect(readLocalMatch("local")).toBeNull();
			expect(readLocalMatch("computer")).toBeNull();
		});

		it("counts as started once a checker moved, though each turn clears its history", () => {
			const [first, ...rest] = fresh.state.points;
			const played = againstComputer({
				...fresh,
				state: {
					...fresh.state,
					points: [...rest, first],
				},
			});
			expect(playHomeListsMatch(againstComputer(fresh))).toBe(false);
			expect(playHomeListsMatch(played)).toBe(true);
			expect(isLocalMatchInProgress(played)).toBe(true);
		});

		it("is offered to resume next to pass-and-play, and removes only itself", () => {
			writeLocalMatch(moved);
			writeLocalMatch(againstComputer({ ...moved, updatedAt: 2 }));
			expect(resumableItems().map((item) => [item.id, item.href])).toEqual([
				["backgammon:local", "/backgammon/local"],
				["backgammon:computer", "/backgammon/computer"],
			]);
			resumableItems()[1].remove();
			expect(readLocalMatch("computer")).toBeNull();
			expect(readLocalMatch("local")).not.toBeNull();
		});
	});
});
