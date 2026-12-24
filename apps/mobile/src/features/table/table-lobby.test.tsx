import { messages } from "@arcadeclub/core/messages";
import { screen } from "@testing-library/react-native";
import { renderScreen } from "../../../test/render-screen";
import { TableLobby } from "./table-lobby";

const words = messages.en.games.cards.lobby;

function renderLobby(options: string[]) {
	return renderScreen(
		<TableLobby
			sessionId="session_1"
			name="Pesten"
			players={{ min: 2, max: 4 }}
			table={{
				session: { joinCode: "ABCD" },
				seats: [
					{
						participantId: null,
						botIndex: null,
						avatar: "fox",
						hue: "pink",
						isHost: true,
					},
					{
						participantId: null,
						botIndex: 0,
						avatar: null,
						hue: null,
						isHost: false,
					},
				],
				you: 0,
				isHost: true,
				options,
			}}
			controls={{
				pending: false,
				error: "",
				addBot: () => {},
				removeSeat: () => {},
				start: () => {},
			}}
			words={words}
			seatName={(seat) => `Seat ${seat + 1}`}
			optionLabel={(id) => (id === "stacking" ? "Stacking" : id)}
			rulesButton="Rules"
			onRules={() => {}}
			rulesSheet={null}
			testPrefix="cards"
		/>,
	);
}

describe("table lobby house rules line on the phone", () => {
	it("shows no line when the only option is the computer's strength", async () => {
		await renderLobby(["strength:easy"]);
		expect(screen.queryByText(new RegExp(words.houseRulesOn))).toBeNull();
	});

	it("lists the house rules without the strength", async () => {
		await renderLobby(["stacking", "strength:easy"]);
		expect(screen.getByText(`${words.houseRulesOn}: Stacking`)).toBeTruthy();
	});
});

describe("table lobby seats on the phone", () => {
	it("shows a player's avatar and no avatar for the computer", async () => {
		await renderLobby([]);
		expect(
			screen.getByTestId("cards-avatar-0", { includeHiddenElements: true }),
		).toBeTruthy();
		expect(
			screen.queryByTestId("cards-avatar-1", { includeHiddenElements: true }),
		).toBeNull();
	});
});
