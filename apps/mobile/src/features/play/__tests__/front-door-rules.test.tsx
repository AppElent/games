/**
 * How to play on Sudoku's, Card Club's and Dice Club's front doors opens a
 * sheet of its own, never the one-line catalog alert, and the clubs' sheets
 * reach every game's rules.
 */
import { CARD_GAME_IDS } from "@arcadeclub/core/cards/engine";
import { DICE_GAME_IDS } from "@arcadeclub/core/dice/engine";
import { messages } from "@arcadeclub/core/messages";
import { useAuth } from "@clerk/expo";
import { fireEvent, screen } from "@testing-library/react-native";
import type { ComponentType } from "react";
import { Alert } from "react-native";
import { renderScreen } from "../../../../test/render-screen";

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
const { cards, dice, sudoku } = en.games;

function entryRoute(href: string): ComponentType {
	return require(`../../../../app${href}/index`).default;
}

async function openHowToPlay(href: string) {
	const Entry = entryRoute(href);
	await renderScreen(<Entry />);
	await fireEvent.press(screen.getByLabelText(en.common.home.rules));
}

beforeEach(() => {
	jest
		.mocked(useAuth)
		.mockReturnValue({ isLoaded: true, isSignedIn: false } as never);
	jest.spyOn(Alert, "alert");
});

afterEach(() => {
	jest.restoreAllMocks();
});

describe("How to play on a front door", () => {
	it("Sudoku explains the goal, a move, the end and every game type", async () => {
		await openHowToPlay("/sudoku");
		expect(screen.getByText(sudoku.rules.heading)).toBeTruthy();
		expect(screen.getByText(sudoku.rules.goal)).toBeTruthy();
		expect(screen.getByText(sudoku.rules.turn.place)).toBeTruthy();
		expect(screen.getByText(sudoku.rules.end.solved)).toBeTruthy();
		expect(screen.getByText(sudoku.rules.variants.killer)).toBeTruthy();
		expect(Alert.alert).not.toHaveBeenCalled();
	});

	it.each([
		[
			"/cards",
			cards.hub.guide,
			cards.rules.heading,
			CARD_GAME_IDS,
			cards.games,
		],
		["/dice", dice.hub.guide, dice.rules.heading, DICE_GAME_IDS, dice.games],
	] as const)(
		"%s explains the club and opens each game's rules",
		async (href, guide, rulesHeading, ids, games) => {
			await openHowToPlay(href);
			expect(screen.getByText(guide.heading)).toBeTruthy();
			expect(screen.getByText(guide.steps.opponents)).toBeTruthy();
			expect(Alert.alert).not.toHaveBeenCalled();
			for (const id of ids) {
				const name = (games as Record<string, { name: string }>)[id].name;
				await fireEvent.press(screen.getByTestId(`club-guide-${id}`));
				expect(
					screen.getByText(rulesHeading.replace("{game}", name)),
				).toBeTruthy();
			}
		},
	);

	it("shows a game's rules with the house rules a new table starts with", async () => {
		await openHowToPlay("/dice");
		await fireEvent.press(screen.getByTestId("club-guide-liars-dice"));
		expect(screen.getByText(dice.rules.bidding.wildOnes)).toBeTruthy();
	});
});
