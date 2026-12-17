import { fireEvent, screen } from "@testing-library/react-native";
import { Stack } from "expo-router";
import { renderScreen } from "../../../test/render-screen";
import { CardsHubScreen } from "../cards/hub/cards-hub-screen";
import { CardSetupScreen } from "../cards/setup/card-setup-screen";

jest.mock("../sessions/host/use-host-session", () => ({
	useHostSession: () => ({ busy: false, error: null, canHost: false }),
}));

afterEach(() => {
	jest.restoreAllMocks();
});

describe("game header", () => {
	it("keeps its options when the screen renders again", async () => {
		const header = jest.spyOn(Stack, "Screen");
		await renderScreen(<CardSetupScreen gameId="pesten" />);
		const renders = header.mock.calls.length;
		await fireEvent.press(screen.getByLabelText(/friends/i));
		expect(header.mock.calls.length).toBeGreaterThan(renders);
		expect(
			new Set(header.mock.calls.map(([props]) => props.options)).size,
		).toBe(1);
	});

	it("says a fixed number of players once", async () => {
		await renderScreen(<CardSetupScreen gameId="klaverjassen" />);
		expect(screen.getByText("4 players")).toBeTruthy();
	});

	it("says it the same way in the hub, and keeps ranges", async () => {
		await renderScreen(<CardsHubScreen />);
		expect(screen.getByText("4 players")).toBeTruthy();
		expect(screen.getByText("2 players")).toBeTruthy();
		expect(screen.getByText("2-5 players")).toBeTruthy();
	});
});
