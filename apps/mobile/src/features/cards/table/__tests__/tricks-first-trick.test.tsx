import {
	createCardGame,
	getCardGame,
	viewCardGame,
} from "@arcadeclub/core/cards/engine";
import type { TricksState, TricksView } from "@arcadeclub/core/cards/tricks";
import { cards } from "@arcadeclub/core/i18n/en/games/cards";
import { screen } from "@testing-library/react-native";
import { renderScreen } from "../../../../../test/render-screen";
import { TricksTable } from "../tricks-table";
import type { CardTableBundle, CardTableControls } from "../use-card-table";

jest.mock(
	"react-native-reanimated",
	() => require("../../../../../test/reanimated-mock").reanimatedMock,
);
jest.mock(
	"react-native-worklets",
	() => require("../../../../../test/reanimated-mock").workletsMock,
);

const seat = (index: number) => ({
	botIndex: index === 0 ? null : index,
	name: index === 0 ? "Me" : null,
	autopilot: false,
	lastSeen: null,
});

async function renderFirstTrick(options: string[]) {
	const game = getCardGame("hartenjagen");
	const dealt = createCardGame(game, options, 4) as TricksState;
	// Seat 3 led the two of clubs; seat 0 has no clubs.
	const state: TricksState = {
		...dealt,
		phase: "playing",
		passDirection: "keep",
		hands: [
			["H4#0", "SQ#0", "D5#0", "S3#0"],
			["C5#0", "D6#0", "S6#0", "H6#0"],
			["C6#0", "D7#0", "S7#0", "H7#0"],
			["C7#0", "D8#0", "S8#0"],
		],
		trick: [{ seat: 3, card: "C2#0" }],
		turn: 0,
		events: [],
	};
	const view = viewCardGame(game, options, state, 0) as TricksView;
	const table = {
		you: 0,
		isHost: true,
		status: "playing",
		options,
		seats: [0, 1, 2, 3].map(seat),
		session: {
			title: "Table",
			joinCode: "ABCD",
			joinMode: "open",
			locked: false,
		},
	} as unknown as CardTableBundle;
	const controls = {
		act: jest.fn(),
		pending: false,
		error: "",
		setAutopilot: jest.fn(),
	} as unknown as CardTableControls;
	await renderScreen(
		<TricksTable game={game} table={table} view={view} controls={controls} />,
	);
	return (card: string) =>
		screen.getByTestId(`hand-${card}`).props.accessibilityState?.disabled ===
		true;
}

describe("TricksTable: no penalty cards on the first trick", () => {
	it("greys out hearts and the queen of spades for a void seat", async () => {
		const disabled = await renderFirstTrick(["noPassing", "cleanFirstTrick"]);
		expect(["H4#0", "SQ#0", "D5#0", "S3#0"].map(disabled)).toEqual([
			true,
			true,
			false,
			false,
		]);
		expect(
			screen.getByText(
				cards.tricks.voidCleanFirstTrick.replace("{suit}", "clubs"),
			),
		).toBeTruthy();
	});

	it("leaves every card playable without the switch", async () => {
		const disabled = await renderFirstTrick(["noPassing"]);
		expect(["H4#0", "SQ#0", "D5#0", "S3#0"].map(disabled)).toEqual([
			false,
			false,
			false,
			false,
		]);
	});
});
