// @vitest-environment jsdom
import { messages } from "@arcadeclub/core/messages";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { TableLobby } from "../Lobby";

const words = messages.en.games.cards.lobby;

function renderLobby(options: string[]) {
	return render(
		<LocaleProvider initialLocale="en">
			<TableLobby
				name="Pesten"
				players={{ min: 2, max: 4 }}
				table={{
					session: { joinCode: "ABCD" },
					seats: [
						{ participantId: null, botIndex: null, isHost: true },
						{ participantId: null, botIndex: 0, isHost: false },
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
			/>
		</LocaleProvider>,
	);
}

describe("table lobby house rules line", () => {
	afterEach(cleanup);

	it("shows no line when the only option is the computer's strength", () => {
		renderLobby(["strength:easy"]);
		expect(screen.queryByText(new RegExp(words.houseRulesOn))).toBeNull();
	});

	it("lists the house rules without the strength", () => {
		renderLobby(["stacking", "strength:easy"]);
		const line = screen.getByText(new RegExp(words.houseRulesOn));
		expect(line.textContent).toBe(`${words.houseRulesOn}: Stacking`);
	});
});
