import { messages } from "@arcadeclub/core/messages";
import { useAuth } from "@clerk/expo";
import { fireEvent, screen } from "@testing-library/react-native";
import { useRouter } from "expo-router";
import { StyleSheet } from "react-native";
import { renderScreen } from "../../../../test/render-screen";
import { useQuery } from "../../../convex/query-cache";
import { darkColors, lightColors } from "../../../theme/tokens";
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
jest.mock("../../../convex/query-cache", () => ({ useQuery: jest.fn() }));

/** `guestRooms.hosting` as the server answers it (APP-1285). */
function guestCap(fullUntil: number | null) {
	jest.mocked(useQuery).mockReturnValue({ fullUntil });
}

function signIn(isSignedIn: boolean) {
	jest.mocked(useAuth).mockReturnValue({ isLoaded: true, isSignedIn } as never);
}

/** The landing's two actions, top first, and whether each is the filled primary. */
function actions() {
	return screen.getAllByTestId(/^landing-(join|host|log-in)$/).map((button) => {
		const { backgroundColor } = StyleSheet.flatten(button.props.style) ?? {};
		return {
			id: button.props.testID,
			primary: [darkColors.accent, lightColors.accent].includes(
				backgroundColor as string,
			),
		};
	});
}

beforeEach(() => {
	push.mockClear();
	jest.mocked(useRouter).mockReturnValue({ push } as never);
	signIn(false);
	guestCap(null);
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

	it("signed out: Join with a code first, then Host a room and How to play", async () => {
		await renderScreen(<PartyLandingScreen id="hitster" />);
		expect(actions()).toEqual([
			{ id: "landing-join", primary: true },
			{ id: "landing-host", primary: false },
		]);
		// A guest hosts too (APP-1285).
		await fireEvent.press(screen.getByText(party.hostRoom));
		expect(push).toHaveBeenLastCalledWith("/hitster/new");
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

	it("signed out at the guest cap: Sign in to host right now", async () => {
		guestCap(Date.now() + 60_000);
		await renderScreen(<PartyLandingScreen id="beat-the-clock" />);
		expect(screen.queryByText(party.hostRoom)).toBeNull();
		expect(actions()).toEqual([
			{ id: "landing-join", primary: true },
			{ id: "landing-log-in", primary: false },
		]);
		await fireEvent.press(screen.getByText(party.signInToHostNow));
		expect(push).toHaveBeenLastCalledWith("/sign-in");
	});

	it("signed in: Host a room opens the room settings", async () => {
		signIn(true);
		guestCap(Date.now() + 60_000);
		await renderScreen(<PartyLandingScreen id="beat-the-clock" />);
		expect(screen.queryByText(party.signInToHostNow)).toBeNull();
		expect(actions()).toEqual([
			{ id: "landing-host", primary: true },
			{ id: "landing-join", primary: false },
		]);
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
