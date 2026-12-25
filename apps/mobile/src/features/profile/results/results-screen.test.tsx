import { screen } from "@testing-library/react-native";
import { getFunctionName } from "convex/server";
import { renderScreen } from "../../../../test/render-screen";
import { useQuery } from "../../../convex/query-cache";
import { ResultsScreen } from "./results-screen";

function session(gameType: string, title: string) {
	return {
		session: {
			_id: "s1",
			_creationTime: 0,
			title,
			gameType,
			endedAt: Date.parse("2026-12-08T20:00:00Z"),
		},
		participants: [],
	};
}

function player(
	name: string | null,
	won = false,
	botIndex: number | null = null,
) {
	return {
		participantId: name ? `p-${name}` : null,
		name,
		botIndex,
		avatar: null,
		hue: null,
		won,
	};
}

function answer(
	bundle: unknown,
	roster: unknown,
	details: Record<string, unknown> = {},
) {
	jest
		.mocked(useQuery)
		.mockImplementation(((fn: never) =>
			getFunctionName(fn) === "profile:resultDetails"
				? roster === null
					? null
					: { players: roster, ...details }
				: bundle) as never);
}

describe("ResultsScreen", () => {
	it.each([
		["sudoku", { elapsedSeconds: 588 }, /9:48/],
		["backgammon", { off: { white: 15, black: 9 } }, /15 – 9/],
		["beat-the-clock", { teamScores: [24, 31] }, /Rockets 31.*Comets 24/],
		["hitster", { sharedCards: 17, coopResult: "lost" }, /17/],
	] as const)("shows the saved %s result", async (game, details, score) => {
		answer(session(game, "Friday"), [], details);
		await renderScreen(<ResultsScreen />);
		expect(screen.getByText(score)).toBeTruthy();
	});
	it("shows Music Timeline scores in placement order", async () => {
		answer(session("hitster", "Music"), [
			{ ...player("Ann"), rank: 2, score: 7 },
			{ ...player("Bob", true), rank: 1, score: 10 },
		]);
		await renderScreen(<ResultsScreen />);
		expect(
			screen.getAllByText(/^(10|7)$/).map((node) => node.props.children),
		).toEqual([10, 7]);
	});

	it("shares a solved puzzle even without a winner seat", async () => {
		answer(session("sudoku", "Sudoku"), []);
		await renderScreen(<ResultsScreen />);
		expect(screen.getByTestId("results-winners")).toHaveTextContent(
			"Solved! 🎉",
		);
		expect(screen.getByRole("button", { name: "Share result" })).toBeTruthy();
	});
	it("lists everyone who played and who won", async () => {
		answer(session("live-quiz", "Friday quiz"), [
			player("Anna", true),
			player("Bram"),
		]);
		await renderScreen(<ResultsScreen />);
		expect(screen.getByText("Bram")).toBeTruthy();
		expect(screen.getByText(/2 participants/)).toBeTruthy();
		expect(screen.getByTestId("results-winners")).toHaveTextContent(/Anna/);
	});

	it("names the computer that won a table", async () => {
		answer(session("dice-games", "Mexen"), [
			player("Noor"),
			player(null, true, 0),
		]);
		await renderScreen(<ResultsScreen />);
		expect(screen.getByText(/2 participants/)).toBeTruthy();
		expect(screen.getByTestId("results-winners")).toHaveTextContent("Anna won");
		// Which Anna: the computer's row, not Noor's, says it won.
		const won = screen.getAllByTestId("results-won");
		expect(won).toHaveLength(1);
		expect(won[0]).toHaveTextContent("Won");
	});

	it("says a game played again has no results until it ends", async () => {
		answer(session("chess", "Chess"), null);
		await renderScreen(<ResultsScreen />);
		expect(
			screen.getByText(
				"This game is being played again. Its results show once it ends.",
			),
		).toBeTruthy();
		expect(screen.queryByText(/participant/)).toBeNull();
	});
});
