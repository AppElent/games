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

function answer(bundle: unknown, roster: unknown, clockTeams?: string[][]) {
	jest
		.mocked(useQuery)
		.mockImplementation(((fn: never) =>
			getFunctionName(fn) === "profile:resultDetails"
				? roster && { players: roster, clockTeams }
				: bundle) as never);
}

describe("ResultsScreen", () => {
	it.each([2, 3, 4])(
		"groups %i teams including tied winners and former players",
		async (count) => {
			const names = ["Ava", "Bo", "Cal", "Dee"].slice(0, count);
			answer(
				session("beat-the-clock", "Clock"),
				[
					player("Quinn"),
					player("Eli"),
					...names.map((name, i) => player(name, i < 2)),
				],
				names.map((name) => [`p-${name}`, "p-Eli"]),
			);
			await renderScreen(<ResultsScreen />);
			expect(
				screen.getAllByRole("header").map((node) => node.props.children),
			).toEqual([
				"Clock",
				...["Comets", "Rockets", "Meteors", "Satellites"].slice(0, count),
				"Team unknown",
			]);
			for (const name of [...names, "Eli", "Quinn"])
				expect(screen.getAllByText(name)).toHaveLength(1);
			expect(screen.queryByTestId("results-winners")).toBeNull();
			expect(screen.getAllByTestId("results-won")).toHaveLength(2);
		},
	);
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
