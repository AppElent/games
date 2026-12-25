// @vitest-environment jsdom
import { messages } from "@arcadeclub/core/messages";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import type { Id } from "../../../../convex/_generated/dataModel";
import { TableLobby } from "../Lobby";

vi.mock("convex/react", () => ({
	useConvexAuth: () => ({ isLoading: false, isAuthenticated: false }),
}));

const words = messages.en.games.cards.lobby;

function renderLobby(options: string[]) {
	return render(
		<LocaleProvider initialLocale="en">
			<TableLobby
				sessionId={"session-1" as Id<"gameSessions">}
				name="Pesten"
				players={{ min: 2, max: 4 }}
				table={{
					session: { joinCode: "ABCD", status: "lobby" },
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

describe("table lobby seats", () => {
	afterEach(cleanup);

	it("shows a player's avatar and the computer's chip", () => {
		const { container } = renderLobby([]);
		const rows = container.querySelectorAll("li");
		expect(rows[0].querySelector("img")).not.toBeNull();
		expect(rows[1].querySelector("img")).toBeNull();
	});
});
