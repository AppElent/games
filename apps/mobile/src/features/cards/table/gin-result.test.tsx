import type { CardId } from "@arcadeclub/core/cards/deck";
import {
	createCardGame,
	getCardGame,
	viewCardGame,
} from "@arcadeclub/core/cards/engine";
import type { GinHandResult, GinView } from "@arcadeclub/core/cards/gin";
import { screen } from "@testing-library/react-native";
import { renderScreen } from "../../../../test/render-screen";
import { GinTable } from "./gin-table";
import type { CardTableBundle, CardTableControls } from "./use-card-table";

jest.mock(
	"react-native-reanimated",
	() => require("../../../../test/reanimated-mock").reanimatedMock,
);
jest.mock(
	"react-native-worklets",
	() => require("../../../../test/reanimated-mock").workletsMock,
);

const ids = (cards: string) =>
	cards.split(" ").map((card) => `${card}#0` as CardId);

const BIG_GIN: GinHandResult = {
	kind: "gin",
	big: true,
	knocker: 0,
	winner: 0,
	points: 70,
	deadwood: [0, 39],
	shown: [
		{
			melds: [ids("S2 S3 S4"), ids("H4 H5 H6 H7"), ids("D8 D9 D10 DJ")],
			deadwood: [],
		},
		{ melds: [ids("HK SK DK")], deadwood: ids("S5 H2 H8 DQ C3 C4 C7") },
	],
};

async function renderResult(result: GinHandResult) {
	const game = getCardGame("gin-rummy");
	const state = createCardGame(game, [], 2);
	const dealt = viewCardGame(game, [], state, 0) as GinView;
	const view: GinView = { ...dealt, phase: "handOver", result, hand: [] };
	const table = {
		you: 0,
		isHost: true,
		status: "playing",
		options: [],
		seats: [0, 1].map((index) => ({
			botIndex: index === 0 ? null : index,
			name: index === 0 ? "Me" : "Anna",
			autopilot: false,
			lastSeen: null,
		})),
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
		<GinTable game={game} table={table} view={view} controls={controls} />,
	);
}

describe("GinTable hand result", () => {
	it("breaks a big gin down and shows each seat's deadwood", async () => {
		await renderResult(BIG_GIN);
		expect(screen.getByTestId("gin-score-breakdown")).toHaveTextContent(
			"39 deadwood + 31 big gin bonus = 70 points",
		);
		expect(screen.getByText(/· 39 deadwood points$/)).toBeTruthy();
		expect(screen.getByText(/· 0 deadwood points$/)).toBeTruthy();
	});

	it("adds no breakdown to a knock", async () => {
		await renderResult({
			...BIG_GIN,
			kind: "knock",
			big: undefined,
			points: 9,
		});
		expect(screen.queryByTestId("gin-score-breakdown")).toBeNull();
	});
});
