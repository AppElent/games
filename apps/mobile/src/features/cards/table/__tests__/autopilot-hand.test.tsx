import {
	type CardGame,
	createCardGame,
	getCardGame,
	viewCardGame,
} from "@arcadeclub/core/cards/engine";
import type { GinView } from "@arcadeclub/core/cards/gin";
import type { RummyView } from "@arcadeclub/core/cards/rummy";
import { fireEvent, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { renderScreen } from "../../../../../test/render-screen";
import { GinTable } from "../gin-table";
import { RummyTable } from "../rummy-table";
import type { CardTableBundle, CardTableControls } from "../use-card-table";

jest.mock(
	"react-native-reanimated",
	() => require("../../../../../test/reanimated-mock").reanimatedMock,
);
jest.mock(
	"react-native-worklets",
	() => require("../../../../../test/reanimated-mock").workletsMock,
);

function tableOf(autopilot: boolean) {
	return {
		you: 0,
		isHost: true,
		status: "playing",
		options: [],
		seats: [0, 1].map((index) => ({
			botIndex: index === 0 ? null : index,
			name: index === 0 ? "Me" : null,
			autopilot: index === 0 && autopilot,
			lastSeen: null,
		})),
		session: {
			title: "Table",
			joinCode: "ABCD",
			joinMode: "open",
			locked: false,
		},
	} as unknown as CardTableBundle;
}

function viewOf(game: CardGame) {
	const state = createCardGame(game, [], 2);
	return viewCardGame(game, [], state, 0);
}

const HAND = ["SA#0", "S2#0", "S3#0", "H5#0", "D5#0", "C5#0", "HK#0", "C9#0"];

const act = jest.fn();
const controls = {
	act,
	pending: false,
	error: "",
	setAutopilot: jest.fn(),
} as unknown as CardTableControls;

const tables: [string, (autopilot: boolean) => ReactElement][] = [
	[
		"jokeren",
		(autopilot) => {
			const game = getCardGame("jokeren");
			const view = {
				...(viewOf(game) as RummyView),
				phase: "play",
				turn: 0,
				hand: HAND,
			} as RummyView;
			return (
				<RummyTable
					game={game}
					table={tableOf(autopilot)}
					view={view}
					controls={controls}
				/>
			);
		},
	],
	[
		"gin-rummy",
		(autopilot) => {
			const game = getCardGame("gin-rummy");
			const view = {
				...(viewOf(game) as GinView),
				phase: "play",
				turn: 0,
				hand: HAND,
			} as GinView;
			return (
				<GinTable
					game={game}
					table={tableOf(autopilot)}
					view={view}
					controls={controls}
				/>
			);
		},
	],
];

const state = () => screen.getByTestId("hand-HK#0").props.accessibilityState;

describe.each(tables)("%s hand on autopilot", (_, tableFor) => {
	afterEach(() => act.mockClear());

	it("ignores a tap while the computer plays the seat, and selects again once it is back", async () => {
		await renderScreen(tableFor(true));
		expect(state()).toMatchObject({ disabled: true, selected: false });
		await fireEvent.press(screen.getByTestId("hand-HK#0"));
		expect(state()).toMatchObject({ selected: false });
		expect(act).not.toHaveBeenCalled();

		await screen.rerender(tableFor(false));
		expect(state()).toMatchObject({ disabled: false, selected: false });
		await fireEvent.press(screen.getByTestId("hand-HK#0"));
		expect(state()).toMatchObject({ selected: true });
		expect(act).not.toHaveBeenCalled();
	});
});
