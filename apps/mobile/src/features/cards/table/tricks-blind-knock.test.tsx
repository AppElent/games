import {
	createCardGame,
	getCardGame,
	viewCardGame,
} from "@arcadeclub/core/cards/engine";
import type { TricksState, TricksView } from "@arcadeclub/core/cards/tricks";
import { messages } from "@arcadeclub/core/messages";
import { fireEvent, screen } from "@testing-library/react-native";
import { renderScreen } from "../../../../test/render-screen";
import { TricksTable } from "./tricks-table";
import type { CardTableBundle, CardTableControls } from "./use-card-table";

// The animation libraries need their native side; plain stand-ins do here.
jest.mock(
	"react-native-reanimated",
	() => require("../../../../test/reanimated-mock").reanimatedMock,
);
jest.mock(
	"react-native-worklets",
	() => require("../../../../test/reanimated-mock").workletsMock,
);

const OPTIONS = ["blindKnock", "fourOfAKind", "witteWas"];
const copy = messages.en.games.cards.tricks;
const button = (name: string) => screen.getByRole("button", { name });

function tableFor(view: TricksView) {
	const seat = (index: number) => ({
		botIndex: index === 0 ? null : index,
		name: index === 0 ? "Me" : null,
		autopilot: false,
		lastSeen: null,
	});
	const table = {
		you: 0,
		isHost: true,
		status: "playing",
		options: OPTIONS,
		seats: view.handCounts.map((_, index) => seat(index)),
		session: {
			title: "Table",
			joinCode: "ABCD",
			joinMode: "open",
			locked: false,
		},
	} as unknown as CardTableBundle;
	const act = jest.fn();
	const controls = {
		act,
		pending: false,
		error: "",
		setAutopilot: jest.fn(),
	} as unknown as CardTableControls;
	return { table, controls, act };
}

describe("TricksTable with Toepen's hand rules", () => {
	const game = getCardGame("toepen");

	it("deals face down, offers a look and a blind knock, and shows no card", async () => {
		const state = createCardGame(game, OPTIONS, 3) as TricksState;
		const view = viewCardGame(game, OPTIONS, state, 0) as TricksView;
		const { table, controls, act } = tableFor(view);
		await renderScreen(
			<TricksTable game={game} table={table} view={view} controls={controls} />,
		);
		for (const card of state.hands[0]) {
			expect(screen.queryByTestId(`hand-${card}`)).toBeNull();
		}
		expect(screen.getAllByLabelText(copy.hiddenCard)).toHaveLength(4);
		await fireEvent.press(button(copy.lookButton));
		expect(act).toHaveBeenCalledWith({ type: "look" });
		expect(button(copy.knockButton)).toBeTruthy();
	});

	it("offers four of a kind and witte was once the cards are seen", async () => {
		const dealt = createCardGame(game, OPTIONS, 3) as TricksState;
		const state: TricksState = {
			...dealt,
			hands: [["S9#0", "H9#0", "D9#0", "C9#0"], ...dealt.hands.slice(1)],
			looked: [true, true, true],
		};
		const view = viewCardGame(game, OPTIONS, state, 0) as TricksView;
		const { table, controls, act } = tableFor(view);
		await renderScreen(
			<TricksTable game={game} table={table} view={view} controls={controls} />,
		);
		await fireEvent.press(button(copy.showFourButton));
		expect(act).toHaveBeenCalledWith({ type: "showFour" });
		await fireEvent.press(button(copy.witteWasButton));
		expect(act).toHaveBeenCalledWith({
			type: "showWitteWas",
			hand: state.hands[0],
		});
	});
});
