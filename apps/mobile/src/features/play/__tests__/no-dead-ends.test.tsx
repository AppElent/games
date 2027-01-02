/**
 * No dead ends: every game the Play tab lists opens on a screen that offers a
 * way in (play, join, host, or sign in to host) and How to play, signed in or out.
 */
import { messages } from "@arcadeclub/core/messages";
import { useAuth } from "@clerk/expo";
import { screen } from "@testing-library/react-native";
import type { ComponentType } from "react";
import { renderScreen } from "../../../../test/render-screen";
import { APP_GAMES } from "../app-games";

jest.mock(
	"react-native-reanimated",
	() => require("../../../../test/reanimated-mock").reanimatedMock,
);
jest.mock(
	"react-native-worklets",
	() => require("../../../../test/reanimated-mock").workletsMock,
);
// Header buttons live in the native header, so the test draws them itself.
jest.mock("expo-router", () => ({
	...jest.requireActual("expo-router"),
	Stack: {
		Screen: ({ options }: { options?: { headerRight?: () => unknown } }) =>
			options?.headerRight?.() ?? null,
	},
	useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
	useLocalSearchParams: () => ({}),
	useFocusEffect: jest.fn(),
	useIsFocused: jest.fn(() => false),
}));
jest.mock("@clerk/expo", () => ({
	useAuth: jest.fn(),
	useUser: jest.fn(() => ({ isLoaded: true, isSignedIn: false, user: null })),
}));

const en = messages.en;
/** The words a way into a game starts with, as the player reads them. */
const WAYS_IN = [
	en.party.landing.joinWithCode,
	en.party.landing.signInToHostNow,
	en.party.landing.hostRoom,
	en.games.cards.hub.joinWithCode,
	en.games.dice.hub.joinWithCode,
	en.games.backgammon.computer.play,
	...Object.values(en.games.sudoku.difficulty),
];

/** Each game's entry route, as `app/<game>/index.tsx` exports it. */
function entryRoute(href: string): ComponentType {
	return require(`../../../../app${href}/index`).default;
}

const games = Object.values(APP_GAMES).map((game) => [game.id, game.href]);

describe.each([false, true])("signed in: %s", (isSignedIn) => {
	beforeEach(() => {
		jest
			.mocked(useAuth)
			.mockReturnValue({ isLoaded: true, isSignedIn } as never);
	});

	it.each(games)("%s offers a way in and How to play", async (_id, href) => {
		const Entry = entryRoute(href as string);
		await renderScreen(<Entry />);
		const labels = screen
			.getAllByRole("button")
			.map((button) => String(button.props.accessibilityLabel ?? ""));
		expect(labels).toContain(en.common.home.rules);
		expect(
			labels.some((label) => WAYS_IN.some((way) => label.startsWith(way))),
		).toBe(true);
	});
});
