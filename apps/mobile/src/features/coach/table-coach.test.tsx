import { strengthOption } from "@arcadeclub/core/bot-strength";
import { CARD_ENGINE } from "@arcadeclub/core/cards/engine";
import { DICE_ENGINE } from "@arcadeclub/core/dice/engine";
import { messages } from "@arcadeclub/core/messages";
import { mulberry32 } from "@arcadeclub/core/random";
import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Dimensions, StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { TestInstance } from "test-renderer";
import { useQuery } from "../../convex/query-cache";
import { LocaleProvider } from "../../i18n";
import { remove, STORAGE_KEYS } from "../../storage/local-store";
import { AppearanceProvider } from "../../theme/appearance";
import { CardTableScreen } from "../cards/table/card-table-screen";
import { DiceTableScreen } from "../dice/table/dice-table-screen";

// The animation libraries need their native side; plain stand-ins do here.
jest.mock(
	"react-native-reanimated",
	() => require("../../../test/reanimated-mock").reanimatedMock,
);
jest.mock(
	"react-native-worklets",
	() => require("../../../test/reanimated-mock").workletsMock,
);

const en = messages.en;

/** iPhone SE (2nd/3rd gen): the smallest phone the app supports. */
const IPHONE_SE = { width: 375, height: 667, scale: 2, fontScale: 1 };

function renderOnSe(screenElement: React.ReactElement) {
	return render(
		<LocaleProvider>
			<AppearanceProvider>
				<SafeAreaProvider
					initialMetrics={{
						frame: { x: 0, y: 0, width: 375, height: 667 },
						insets: { top: 20, left: 0, right: 0, bottom: 0 },
					}}
				>
					{screenElement}
				</SafeAreaProvider>
			</AppearanceProvider>
		</LocaleProvider>,
	);
}

const SEATS = [
	{
		participantId: "p1",
		botIndex: null,
		autopilot: false,
		name: "Sam",
		lastSeen: null,
		isHost: true,
	},
	{
		participantId: null,
		botIndex: 0,
		autopilot: false,
		name: null,
		lastSeen: null,
		isHost: false,
	},
];

/** The shape `getTable` returns: you in seat 0 against one computer player. */
function tableOf(gameId: string, options: string[], view: unknown) {
	return {
		session: {
			title: "Table",
			joinCode: null,
			joinMode: "open",
			locked: false,
		},
		gameId,
		options,
		status: "playing",
		seats: SEATS,
		you: 0,
		isHost: true,
		view,
	};
}

/** Every element in render order. */
function inOrder(root: TestInstance): TestInstance[] {
	return [
		root,
		...root.children.flatMap((child) =>
			typeof child === "string" ? [] : inOrder(child),
		),
	];
}

/** In flow: neither the tip nor anything around it is laid over the screen. */
function expectInFlow(tip: TestInstance) {
	for (let node: TestInstance | null = tip; node; node = node.parent) {
		const style = StyleSheet.flatten(node.props.style) ?? {};
		expect(style.position).not.toBe("absolute");
	}
}

function pestenTable() {
	const options = [strengthOption("easy")];
	const state = CARD_ENGINE.create("pesten", options, 2, mulberry32(7), 0);
	return tableOf(
		"pesten",
		options,
		CARD_ENGINE.view("pesten", options, state, 0),
	);
}

function yatzyTable() {
	const options = [strengthOption("normal")];
	const random = mulberry32(7);
	const dealt = DICE_ENGINE.create("yatzy", options, 2, random, 0);
	const rolled = DICE_ENGINE.apply(
		"yatzy",
		options,
		dealt,
		0,
		{ type: "roll", keep: [] },
		random,
	);
	return tableOf(
		"yatzy",
		options,
		DICE_ENGINE.view("yatzy", options, rolled, 0),
	);
}

describe("first-game coach at the card and dice tables", () => {
	beforeAll(() => {
		Dimensions.set({ window: IPHONE_SE, screen: IPHONE_SE });
	});
	beforeEach(() => {
		remove(STORAGE_KEYS.coach);
		jest.spyOn(AccessibilityInfo, "announceForAccessibility");
	});
	afterEach(() => jest.restoreAllMocks());

	it("shows a Pesten tip between the table and your hand at iPhone SE size", async () => {
		jest.mocked(useQuery).mockReturnValue(pestenTable());
		await renderOnSe(<CardTableScreen sessionId="session-1" />);

		const tip = await screen.findByTestId("coach-tip");
		expectInFlow(tip);

		const order = inOrder(screen.container);
		const at = (node: TestInstance) => order.indexOf(node);
		const hand = screen.getAllByTestId(/^hand-/);
		expect(at(screen.getByTestId("cards-strength"))).toBeLessThan(at(tip));
		expect(at(tip)).toBeLessThan(at(hand[0]));
	});

	it("says how well the computer plays at a Pesten table", async () => {
		jest.mocked(useQuery).mockReturnValue(pestenTable());
		await renderOnSe(<CardTableScreen sessionId="session-1" />);
		await act(async () => {});

		expect(screen.getByTestId("cards-strength")).toHaveTextContent(
			"Computer: Easy",
		);
	});

	it("shows a Yatzy tip under the dice and over the score sheet at iPhone SE size", async () => {
		jest.mocked(useQuery).mockReturnValue(yatzyTable());
		await renderOnSe(<DiceTableScreen sessionId="session-1" />);

		const tip = await screen.findByTestId("coach-tip");
		expect(
			screen.getByText(
				`${en.common.coach.label}: ${en.games.dice.coach.keepDice.replace("{rolls}", "3")}`,
			),
		).toBeTruthy();
		expectInFlow(tip);

		const order = inOrder(screen.container);
		const at = (node: TestInstance) => order.indexOf(node);
		expect(at(screen.getByTestId("dice-die-0"))).toBeLessThan(at(tip));
		expect(at(screen.getByTestId("dice-roll"))).toBeLessThan(at(tip));
		expect(at(tip)).toBeLessThan(at(screen.getAllByTestId(/^dice-score-/)[0]));
		expect(screen.getByTestId("dice-strength")).toHaveTextContent(
			"Computer: Normal",
		);
	});

	it("shows tips in a first game at a table of friends too", async () => {
		const friends = [
			SEATS[0],
			{ ...SEATS[0], participantId: "p2", name: "Kim" },
		];
		jest.mocked(useQuery).mockReturnValue({ ...yatzyTable(), seats: friends });
		const yatzy = await renderOnSe(<DiceTableScreen sessionId="session-1" />);

		expect(await screen.findByTestId("coach-tip")).toBeTruthy();
		expect(screen.queryByTestId("dice-strength")).toBeNull();
		await yatzy.unmount();

		jest.mocked(useQuery).mockReturnValue({ ...pestenTable(), seats: friends });
		await renderOnSe(<CardTableScreen sessionId="session-1" />);

		expect(await screen.findByTestId("coach-tip")).toBeTruthy();
		expect(screen.queryByTestId("cards-strength")).toBeNull();
	});
});
