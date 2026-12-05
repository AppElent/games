import { getBackgammonWinner } from "@arcadeclub/core/backgammon";
import { COMPUTER_COLOR } from "@arcadeclub/core/backgammon-local";
import { act, renderHook } from "@testing-library/react-native";
import {
	clearLocalMatch,
	readLocalMatch,
	startComputerMatch,
} from "./local-match-store";
import { COMPUTER_PACE_MS, useLocalMatch } from "./use-local-match";

describe("a match against the computer", () => {
	beforeEach(() => {
		jest.useFakeTimers();
		clearLocalMatch("computer");
	});
	afterEach(() => jest.useRealTimers());

	it("waits for the player, then plays the computer's whole turn and hands back", async () => {
		startComputerMatch("normal");
		const { result } = await renderHook(() => useLocalMatch("computer"));
		const start = result.current.match.state.points;

		// White's turn: the computer does nothing however long it waits.
		await act(() => jest.advanceTimersByTime(COMPUTER_PACE_MS * 3));
		expect(result.current.match.state).toEqual(
			readLocalMatch("computer")?.state,
		);
		expect(result.current.match.state.activeColor).toBe("white");

		await act(() => {
			result.current.dispatch({ type: "roll", dice: [3, 1] });
		});
		await act(() => {
			result.current.dispatch({
				type: "move",
				plan: {
					steps: [
						{ from: 8, to: 5, die: 3, dieIndex: 0 },
						{ from: 6, to: 5, die: 1, dieIndex: 1 },
					],
				},
				dice: [4, 2],
			});
		});
		if (result.current.match.state.activeColor === "white") {
			await act(() => {
				result.current.dispatch({ type: "endTurn", dice: [4, 2] });
			});
		}
		expect(result.current.match.state.activeColor).toBe(COMPUTER_COLOR);

		// One roll or checker per beat until the turn is back with White.
		for (
			let beat = 0;
			beat < 10 && result.current.match.state.activeColor === COMPUTER_COLOR;
			beat++
		) {
			await act(() => jest.advanceTimersByTime(COMPUTER_PACE_MS));
		}
		expect(result.current.match.state.activeColor).toBe("white");
		expect(result.current.match.state.points).not.toEqual(start);
		expect(getBackgammonWinner(result.current.match.state.off)).toBeNull();
		// Saved as it goes, in the computer's own slot.
		expect(readLocalMatch("computer")).toEqual(result.current.match);
	});

	it("starts over with the same strength", async () => {
		startComputerMatch("easy");
		const { result } = await renderHook(() => useLocalMatch("computer"));
		await act(() => result.current.restartKeepingOptions());
		expect(result.current.match.computer).toEqual({
			color: COMPUTER_COLOR,
			strength: "easy",
		});
	});
});
