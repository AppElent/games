import {
	COMPUTER_COLOR,
	newLocalMatch,
} from "@arcadeclub/core/backgammon-local";
import { messages } from "@arcadeclub/core/messages";
import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { Stack, useFocusEffect } from "expo-router";
import { useEffect } from "react";
import { Alert } from "react-native";
import Backgammon from "../../../../app/backgammon";
import Clock from "../../../../app/beat-the-clock";
import Cards from "../../../../app/cards";
import Dice from "../../../../app/dice";
import Hitster from "../../../../app/hitster";
import Sudoku from "../../../../app/sudoku";
import { renderScreen } from "../../../../test/render-screen";
import { remove, STORAGE_KEYS } from "../../../storage/local-store";
import { dismissWelcome } from "../../../storage/welcome";
import {
	clearLocalMatch,
	writeLocalMatch,
} from "../../backgammon/local/local-match-store";
import { CardSetupScreen } from "../../cards/setup/card-setup-screen";
import { DiceSetupScreen } from "../../dice/setup/dice-setup-screen";
import {
	deleteSudokuSave,
	type GridSave,
	listSudokuSaves,
	writeSudokuSave,
} from "../../sudoku/saves/sudoku-save-store";
import { APP_GAMES, type AppGameType } from "../app-games";
import { PlayHomeScreen } from "./play-home-screen";

jest.mock("../../../updates/use-app-update", () => ({
	useAppUpdate: () => ({ ready: false }),
}));
jest.mock("../../../convex/query-cache", () => ({
	useQuery: jest.fn(),
	useQueries: () => ({}),
}));
jest.mock("convex/react", () => ({
	...jest.requireActual("convex/react"),
	useConvexConnectionState: () => ({ isWebSocketConnected: true }),
	useConvexAuth: () => ({ isAuthenticated: false }),
	useMutation: () => jest.fn(),
}));
const routes = {
	sudoku: Sudoku,
	backgammon: Backgammon,
	hitster: Hitster,
	"beat-the-clock": Clock,
	"card-games": Cards,
	"dice-games": Dice,
};
const games = Object.keys(APP_GAMES) as AppGameType[];
it.each(games)("renders the illustrated %s header on entry", async (id) => {
	const Route = routes[id];
	await renderScreen(<Route />);
	const header = screen.getByTestId(`header-${id}`);
	expect(header).toHaveStyle({ backgroundColor: expect.anything() });
	expect(
		within(header).getByTestId(`art-${id}`, { includeHiddenElements: true }),
	).toBeTruthy();
});
it("offers an illustrated card for every game and remembers dismissal", async () => {
	remove(STORAGE_KEYS.welcome);
	const view = await renderScreen(<PlayHomeScreen />);
	for (const id of games) {
		const card = screen.getByTestId(`play-${id}`);
		expect(
			within(card).getByTestId(`art-${id}`, { includeHiddenElements: true }),
		).toBeTruthy();
	}
	await fireEvent.press(screen.getByTestId("welcome-hide"));
	await view.unmount();
	await renderScreen(<PlayHomeScreen />);
	expect(screen.queryByTestId("welcome-hide")).toBeNull();
});

it.each([
	{ Setup: CardSetupScreen, gameId: "pesten", range: "2-8" },
	{ Setup: DiceSetupScreen, gameId: "yatzy", range: "1-6" },
])(
	"shows the $gameId player range, compact title and game rules",
	async ({ Setup, gameId, range }) => {
		const nav = jest.spyOn(Stack, "Screen");
		try {
			await renderScreen(<Setup gameId={gameId} />);
			const options = () =>
				nav.mock.lastCall?.[0].options as {
					title: string;
					headerRight: () => React.ReactElement;
				};
			expect(options().title).toBe("");
			expect(screen.getByText(new RegExp(range))).toBeTruthy();
			await fireEvent.scroll(screen.getByTestId("game-scroll"), {
				nativeEvent: { contentOffset: { y: 200 } },
			});
			expect(options().title.toLowerCase()).toBe(gameId);
			const button = options().headerRight();
			await act(async () => {
				(button.props as { onPress: () => void }).onPress();
			});
			expect(screen.getByText(/^(goal|doel)$/i)).toBeTruthy();
		} finally {
			nav.mockRestore();
		}
	},
);

it("removes a saved game from Continue with its visible button", async () => {
	dismissWelcome();
	const match = newLocalMatch(1);
	writeLocalMatch({ ...match, history: [match.state] });
	const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
	// The Play tab reads its list when it gains focus.
	jest
		.mocked(useFocusEffect)
		.mockImplementation((effect) => useEffect(effect, [effect]));
	try {
		await renderScreen(<PlayHomeScreen />);
		const button = screen.getByRole("button", {
			name: /^Remove Backgammon, Pass-and-play · /,
		});
		await fireEvent.press(button);
		expect(alert.mock.lastCall?.[0]).toBe(messages.en.play.removeSavedTitle);
		await act(async () => {
			alert.mock.lastCall?.[2]
				?.find(({ style }) => style === "destructive")
				?.onPress?.();
		});
		expect(screen.queryByTestId("continue-backgammon:local")).toBeNull();
	} finally {
		alert.mockRestore();
		jest.mocked(useFocusEffect).mockReset();
		remove(STORAGE_KEYS.welcome);
		remove(STORAGE_KEYS.backgammonLocal);
	}
});

describe("same-game Continue cards", () => {
	beforeEach(() => {
		dismissWelcome();
		jest
			.mocked(useFocusEffect)
			.mockImplementation((effect) => useEffect(effect, [effect]));
	});
	afterEach(() => {
		jest.mocked(useFocusEffect).mockReset();
		remove(STORAGE_KEYS.welcome);
		clearLocalMatch("local");
		clearLocalMatch("computer");
		for (const save of listSudokuSaves()) deleteSudokuSave(save.id);
	});
	const names = () =>
		screen
			.getAllByRole("button", { name: /^Remove / })
			.map((button) => button.props.accessibilityLabel as string);

	it("names each backgammon save's mode on its card and remove button", async () => {
		// Continue lists newest first: pass-and-play is the newer save.
		const now = Date.now();
		for (const match of [
			newLocalMatch(now),
			newLocalMatch(now - 60_000, undefined, {
				color: COMPUTER_COLOR,
				strength: "normal",
			}),
		])
			writeLocalMatch({ ...match, history: [match.state] });
		await renderScreen(<PlayHomeScreen />);
		expect(names()).toEqual([
			expect.stringMatching(/^Remove Backgammon, Pass-and-play · /),
			expect.stringMatching(/^Remove Backgammon, Against the computer · /),
		]);
		expect(screen.getByText(/^Against the computer · /)).toBeTruthy();
	});

	it("names each Sudoku save by its puzzle", async () => {
		const save = (id: string, variant: "classic" | "killer"): GridSave => ({
			id,
			variant,
			difficulty: "hard",
			updatedAt: Date.now(),
			elapsedSeconds: 0,
			status: "active",
			board: {
				givens: "0".repeat(81),
				digits: "0".repeat(81),
				corner: new Array(81).fill(0),
				center: new Array(81).fill(0),
				colors: new Array(81).fill(0),
			},
			solution: "1".repeat(81),
			autoCleanup: true,
		});
		writeSudokuSave(save("a", "classic"));
		writeSudokuSave(save("b", "killer"));
		await renderScreen(<PlayHomeScreen />);
		expect(names().sort()).toEqual([
			expect.stringMatching(/^Remove Sudoku, Classic · Hard · /),
			expect.stringMatching(/^Remove Sudoku, Killer · Hard · /),
		]);
	});
});
