import { screen } from "@testing-library/react-native";
import { renderScreen } from "../../../../test/render-screen";
import { useQuery } from "../../../convex/query-cache";
import { ResultsScreen } from "./results-screen";

function quiz() {
	return {
		session: {
			_id: "s1",
			_creationTime: 0,
			title: "Friday quiz",
			gameType: "live-quiz",
			endedAt: Date.parse("2026-12-08T20:00:00Z"),
			winnerParticipantIds: ["p1"],
		},
		participants: [
			{ _id: "h", displayName: "Quizmaster", role: "host" },
			{ _id: "p1", displayName: "Anna", role: "player" },
			{ _id: "p2", displayName: "Bram", role: "player" },
		],
	};
}

describe("ResultsScreen", () => {
	it("lists who answered a live quiz, not its host", async () => {
		jest.mocked(useQuery).mockReturnValue(quiz());
		await renderScreen(<ResultsScreen />);
		expect(screen.getByText("Bram")).toBeTruthy();
		expect(screen.queryByText("Quizmaster")).toBeNull();
		expect(screen.getByText(/2 participants/)).toBeTruthy();
	});
});
