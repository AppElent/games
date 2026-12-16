import { fireEvent, screen, within } from "@testing-library/react-native";
import Backgammon from "../../../../app/backgammon";
import Clock from "../../../../app/beat-the-clock";
import Cards from "../../../../app/cards";
import Dice from "../../../../app/dice";
import Hitster from "../../../../app/hitster";
import Sudoku from "../../../../app/sudoku";
import { renderScreen } from "../../../../test/render-screen";
import { remove, STORAGE_KEYS } from "../../../storage/local-store";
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
