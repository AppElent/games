import { messages } from "@arcadeclub/core/messages";
import { useAuth } from "@clerk/expo";
import { fireEvent, screen } from "@testing-library/react-native";
import { useRouter } from "expo-router";
import { renderScreen } from "../../../../test/render-screen";
import { PartyLandingScreen } from "./party-landing-screen";

const party = messages.en.party.landing;

const push = jest.fn();
jest.mock("expo-router", () => ({
	...jest.requireActual("expo-router"),
	// Header buttons live in the native header, so the test draws them itself.
	Stack: {
		Screen: ({ options }: { options: { headerRight?: () => unknown } }) =>
			options.headerRight?.() ?? null,
	},
	useRouter: jest.fn(),
}));
jest.mock("@clerk/expo", () => ({ useAuth: jest.fn() }));

function signIn(isSignedIn: boolean) {
	jest.mocked(useAuth).mockReturnValue({ isLoaded: true, isSignedIn } as never);
}

beforeEach(() => {
	push.mockClear();
	jest.mocked(useRouter).mockReturnValue({ push } as never);
	signIn(false);
});

describe("PartyLandingScreen", () => {
	it.each([
		["hitster", party.hitster],
		["beat-the-clock", party.beatTheClock],
	] as const)("tells what %s is and how a game goes", async (id, game) => {
		await renderScreen(<PartyLandingScreen id={id} />);
		expect(screen.getByText(game.pitch)).toBeTruthy();
		expect(screen.getByText(game.players)).toBeTruthy();
		expect(screen.getByText(game.length)).toBeTruthy();
		for (const step of [game.steps.one, game.steps.two, game.steps.three]) {
			expect(screen.getByText(step.title)).toBeTruthy();
		}
	});

	it("signed out: Log in to host, Join with a code and How to play", async () => {
		await renderScreen(<PartyLandingScreen id="hitster" />);
		expect(screen.queryByText(party.hostRoom)).toBeNull();
		await fireEvent.press(screen.getByText(party.logInToHost));
		expect(push).toHaveBeenLastCalledWith("/sign-in");
		await fireEvent.press(screen.getByText(party.joinWithCode));
		expect(push).toHaveBeenLastCalledWith("/join");

		await fireEvent.press(screen.getByTestId("landing-how-to-play"));
		// The sheet opens with the game's rules.
		expect(
			screen.getByText(
				messages.en.games.hitster.bits.rules.listenTogetherHeading,
			),
		).toBeTruthy();
	});

	it("signed in: Host a room opens the room settings", async () => {
		signIn(true);
		await renderScreen(<PartyLandingScreen id="beat-the-clock" />);
		expect(screen.queryByText(party.logInToHost)).toBeNull();
		await fireEvent.press(screen.getByText(party.hostRoom));
		expect(push).toHaveBeenLastCalledWith("/beat-the-clock/new");
		expect(screen.getByText(party.joinWithCode)).toBeTruthy();
		// Both the header's ? and the visible link say How to play.
		expect(screen.getAllByLabelText(party.howToPlay)).toHaveLength(2);
		await fireEvent.press(screen.getByTestId("landing-how-to-play"));
		expect(
			screen.getByText(`1. ${messages.en.games.beatTheClock.howTo[0]}`),
		).toBeTruthy();
	});
});
