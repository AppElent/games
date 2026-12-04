import { fireEvent, screen, within } from "@testing-library/react-native";
import { renderScreen } from "../../../test/render-screen";
import { CardSetupScreen } from "../cards/setup/card-setup-screen";
import { DiceSetupScreen } from "../dice/setup/dice-setup-screen";

const mockHost = jest.fn(async (_options: { options: string[] }) => null);

jest.mock("../sessions/host/use-host-session", () => ({
	useHostSession: () => ({
		host: mockHost,
		busy: false,
		error: null,
		isSignedIn: false,
		canHost: false,
	}),
}));

function selected(prefix: string) {
	return within(screen.getByTestId(`${prefix}-strength`))
		.getAllByRole("radio", { selected: true })
		.map((node) => node.props.accessibilityLabel);
}

describe("computer strength when opening a table", () => {
	beforeEach(() => mockHost.mockClear());

	it("starts at Hard and opens the table at the strength picked", async () => {
		await renderScreen(<DiceSetupScreen gameId="yatzy" />);

		expect(selected("dice")).toEqual(["Hard"]);
		await fireEvent.press(screen.getByLabelText("Easy"));
		await fireEvent.press(screen.getByTestId("dice-create"));

		expect(mockHost).toHaveBeenCalledTimes(1);
		expect(mockHost.mock.calls[0][0].options).toContain("strength:easy");
	});

	it("offers it at a card game whose levels play apart", async () => {
		await renderScreen(<CardSetupScreen gameId="pesten" />);
		expect(selected("cards")).toEqual(["Hard"]);
	});

	it("offers nothing at Mau Mau, whose levels barely differ", async () => {
		await renderScreen(<CardSetupScreen gameId="maumau" />);
		expect(screen.queryByTestId("cards-strength")).toBeNull();
	});

	it("offers nothing when playing friends", async () => {
		await renderScreen(<DiceSetupScreen gameId="yatzy" />);
		await fireEvent.press(screen.getByLabelText(/friends/i));
		expect(screen.queryByTestId("dice-strength")).toBeNull();
	});
});
