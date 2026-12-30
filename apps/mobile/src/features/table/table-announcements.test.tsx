import { strengthOption } from "@arcadeclub/core/bot-strength";
import { CARD_ENGINE } from "@arcadeclub/core/cards/engine";
import type { SheddingState } from "@arcadeclub/core/cards/shedding";
import { DICE_ENGINE } from "@arcadeclub/core/dice/engine";
import { fmt, plural } from "@arcadeclub/core/i18n/format";
import { messages } from "@arcadeclub/core/messages";
import { mulberry32 } from "@arcadeclub/core/random";
import {
	ANNOUNCE_SETTLE_MS,
	type TableNews,
} from "@arcadeclub/core/table-announce";
import {
	act,
	fireEvent,
	renderHook,
	screen,
} from "@testing-library/react-native";
import { useMutation } from "convex/react";
import { AccessibilityInfo, Platform } from "react-native";
import { renderScreen } from "../../../test/render-screen";
import type { Id } from "../../convex/api";
import { useQuery } from "../../convex/query-cache";
import { CardTableScreen } from "../cards/table/card-table-screen";
import { DiceTableScreen } from "../dice/table/dice-table-screen";
import { forgetSeat, rememberSeat } from "../sessions/session-seats";
import { useTableAnnouncer } from "./use-table-announcer";

// The animation libraries need their native side; plain stand-ins do here.
jest.mock(
	"react-native-reanimated",
	() => require("../../../test/reanimated-mock").reanimatedMock,
);
jest.mock(
	"react-native-worklets",
	() => require("../../../test/reanimated-mock").workletsMock,
);

// The shared mock takes every move; a test that refuses one swaps it out.
const acceptMoves = jest.mocked(useMutation).getMockImplementation();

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

/** Sam's stored seat, so moves reach the (mocked) server. */
const SAM = {
	sessionId: "session-1" as Id<"gameSessions">,
	gameType: "card-games",
	participantId: "p1" as Id<"sessionParticipants">,
	seatSecret: "secret-sam-0123456789",
} as const;

let announce: jest.SpyInstance;
let focus: jest.SpyInstance;

beforeEach(() => {
	jest.useFakeTimers();
	announce = jest
		.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
		.mockImplementation(() => {});
	focus = jest
		.spyOn(AccessibilityInfo, "sendAccessibilityEvent")
		.mockImplementation(() => {});
	announce.mockClear();
	focus.mockClear();
	forgetSeat("session-1");
	if (acceptMoves) jest.mocked(useMutation).mockImplementation(acceptMoves);
});

afterEach(() => {
	jest.useRealTimers();
	jest.restoreAllMocks();
});

const settle = () =>
	act(() => {
		jest.advanceTimersByTime(ANNOUNCE_SETTLE_MS);
	});

describe("useTableAnnouncer", () => {
	it("runs on iOS", () => {
		expect(Platform.OS).toBe("ios");
	});

	it("stays quiet about the table it opens on", async () => {
		await renderHook(() =>
			useTableAnnouncer({ seq: 4, text: "Anna rolled 6" }, "Your turn"),
		);
		await settle();
		expect(announce).not.toHaveBeenCalled();
	});

	it("queues the move, then the new turn, as one announcement", async () => {
		type Props = { news: TableNews; turn: string | null };
		const { rerender } = await renderHook(
			({ news, turn }: Props) => useTableAnnouncer(news, turn),
			{ initialProps: { news: null, turn: "Your turn" } as Props },
		);
		// The turn changes in the same render as the move that ended it.
		await rerender({
			news: { seq: 1, text: "You play the jack of clubs and name spades." },
			turn: "Anna's turn",
		});
		expect(announce).not.toHaveBeenCalled();
		await settle();
		expect(announce).toHaveBeenCalledTimes(1);
		expect(announce).toHaveBeenCalledWith(
			"You play the jack of clubs and name spades. Anna's turn.",
			{ queue: true },
		);
	});
});

describe("Pesten on the phone", () => {
	const options = [strengthOption("easy")];
	const dealt = CARD_ENGINE.create(
		"pesten",
		options,
		2,
		mulberry32(7),
		0,
	) as SheddingState;
	const state: SheddingState = {
		...dealt,
		turn: 0,
		hands: [["HJ#0", ...dealt.hands[0].slice(0, 3)], dealt.hands[1]],
	};
	const words = messages.en.games.cards;

	it("moves focus to the suit picker and back to the jack on cancel", async () => {
		jest
			.mocked(useQuery)
			.mockReturnValue(
				tableOf(
					"pesten",
					options,
					CARD_ENGINE.view("pesten", options, state, 0),
				),
			);
		await renderScreen(<CardTableScreen sessionId="session-1" />);

		await fireEvent.press(screen.getByTestId("hand-HJ#0"));
		expect(screen.getByText(words.shedding.chooseSuit)).toBeTruthy();
		expect(focus).toHaveBeenCalledTimes(1);
		expect(focus).toHaveBeenLastCalledWith(expect.anything(), "focus");
		const heading = focus.mock.calls[0][0];
		// The focusable header View, not the Text inside it.
		expect(heading.props.testID).toBe("cards-suit-heading");

		await fireEvent.press(screen.getByTestId("cards-suit-cancel"));
		expect(focus).toHaveBeenCalledTimes(2);
		expect(focus.mock.calls[1][0].props.testID).toBe("hand-HJ#0");
		expect(focus).toHaveBeenLastCalledWith(expect.anything(), "focus");
	});

	it("returns focus to the hand once the chosen jack has left it", async () => {
		rememberSeat(SAM);
		jest
			.mocked(useQuery)
			.mockReturnValue(
				tableOf(
					"pesten",
					options,
					CARD_ENGINE.view("pesten", options, state, 0),
				),
			);
		const { rerender } = await renderScreen(
			<CardTableScreen sessionId="session-1" />,
		);
		await act(async () => {});
		await fireEvent.press(screen.getByTestId("hand-HJ#0"));
		await fireEvent.press(screen.getByRole("button", { name: words.suits.S }));
		await act(async () => {});
		// The jack is still held until the server takes the play.
		expect(focus).toHaveBeenCalledTimes(1);

		const played = CARD_ENGINE.apply(
			"pesten",
			options,
			state,
			0,
			{ type: "play", card: "HJ#0", suit: "S" },
			mulberry32(1),
		);
		jest
			.mocked(useQuery)
			.mockReturnValue(
				tableOf(
					"pesten",
					options,
					CARD_ENGINE.view("pesten", options, played, 0),
				),
			);
		await rerender(<CardTableScreen sessionId="session-1" />);
		expect(focus).toHaveBeenCalledTimes(2);
		expect(focus).toHaveBeenLastCalledWith(expect.anything(), "focus");
		const landed = focus.mock.calls[1][0].props.testID;
		expect(landed).toMatch(/^hand-/);
		expect(landed).not.toBe("hand-HJ#0");
	});

	it("lands back on the jack when the server refuses the play", async () => {
		rememberSeat(SAM);
		jest.mocked(useMutation).mockImplementation(
			() =>
				Object.assign(
					jest.fn((args: { action?: unknown }) =>
						args?.action
							? Promise.reject(new Error("refused"))
							: Promise.resolve(null),
					),
					{ withOptimisticUpdate: () => {} },
				) as unknown as ReturnType<typeof useMutation>,
		);
		jest
			.mocked(useQuery)
			.mockReturnValue(
				tableOf(
					"pesten",
					options,
					CARD_ENGINE.view("pesten", options, state, 0),
				),
			);
		await renderScreen(<CardTableScreen sessionId="session-1" />);
		await act(async () => {});
		await fireEvent.press(screen.getByTestId("hand-HJ#0"));
		await fireEvent.press(screen.getByRole("button", { name: words.suits.S }));
		await act(async () => {});
		expect(focus).toHaveBeenCalledTimes(2);
		expect(focus.mock.calls[1][0].props.testID).toBe("hand-HJ#0");
	});

	it("speaks your move before the computer's turn", async () => {
		jest
			.mocked(useQuery)
			.mockReturnValue(
				tableOf(
					"pesten",
					options,
					CARD_ENGINE.view("pesten", options, state, 0),
				),
			);
		const { rerender } = await renderScreen(
			<CardTableScreen sessionId="session-1" />,
		);
		await settle();
		expect(announce).not.toHaveBeenCalled();

		const played = CARD_ENGINE.apply(
			"pesten",
			options,
			state,
			0,
			{ type: "play", card: "HJ#0", suit: "S" },
			mulberry32(1),
		);
		jest
			.mocked(useQuery)
			.mockReturnValue(
				tableOf(
					"pesten",
					options,
					CARD_ENGINE.view("pesten", options, played, 0),
				),
			);
		await rerender(<CardTableScreen sessionId="session-1" />);
		await settle();

		const move = String(screen.getByTestId("cards-ticker").props.children);
		const turn = String(screen.getByTestId("cards-turn").props.children);
		expect(turn).not.toBe(words.table.yourTurn);
		expect(announce).toHaveBeenCalledTimes(1);
		const [spoken, how] = announce.mock.calls[0];
		expect(how).toEqual({ queue: true });
		expect(spoken.indexOf(move.replace(/\.$/, ""))).toBe(0);
		expect(spoken.endsWith(`${turn}.`)).toBe(true);
	});
});

describe("Yatzy on the phone", () => {
	const options = [strengthOption("normal")];

	it("speaks your score before who rolls next", async () => {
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
		jest
			.mocked(useQuery)
			.mockReturnValue(
				tableOf(
					"yatzy",
					options,
					DICE_ENGINE.view("yatzy", options, rolled, 0),
				),
			);
		const { rerender } = await renderScreen(
			<DiceTableScreen sessionId="session-1" />,
		);
		await settle();
		expect(announce).not.toHaveBeenCalled();

		const scored = DICE_ENGINE.apply(
			"yatzy",
			options,
			rolled,
			0,
			{ type: "score", category: "chance" },
			random,
		);
		jest
			.mocked(useQuery)
			.mockReturnValue(
				tableOf(
					"yatzy",
					options,
					DICE_ENGINE.view("yatzy", options, scored, 0),
				),
			);
		await rerender(<DiceTableScreen sessionId="session-1" />);
		await settle();

		const news = String(screen.getByTestId("dice-last-score").props.children);
		const turn = String(screen.getByTestId("dice-turn").props.children);
		expect(turn).not.toBe(messages.en.games.dice.table.yourTurn);
		expect(announce).toHaveBeenCalledTimes(1);
		expect(announce.mock.calls[0][0]).toBe(
			`${news.replace(/\.$/, "")}. ${turn}.`,
		);
	});

	it("speaks your score and the computer's roll that arrive together", async () => {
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
		const showing = (state: typeof rolled) =>
			jest
				.mocked(useQuery)
				.mockReturnValue(
					tableOf(
						"yatzy",
						options,
						DICE_ENGINE.view("yatzy", options, state, 0),
					),
				);
		showing(rolled);
		const { rerender } = await renderScreen(
			<DiceTableScreen sessionId="session-1" />,
		);
		await settle();

		const scored = DICE_ENGINE.apply(
			"yatzy",
			options,
			rolled,
			0,
			{ type: "score", category: "chance" },
			random,
		);
		// One subscription update carries the score and the computer's first roll.
		const botRolled = DICE_ENGINE.apply(
			"yatzy",
			options,
			scored,
			1,
			{ type: "roll", keep: [] },
			random,
		);
		showing(botRolled);
		await rerender(<DiceTableScreen sessionId="session-1" />);
		await settle();

		const dice = messages.en.games.dice;
		const [scoreEvent, rollEvent] = botRolled.events.slice(-2);
		if (scoreEvent.type !== "score" || rollEvent.type !== "roll") {
			throw new Error("expected a score, then a roll");
		}
		const scoreLine = fmt(dice.table.lastScored, {
			name: dice.table.you,
			points: scoreEvent.points + scoreEvent.bonus,
			category: dice.categories.chance,
		});
		const rollLine = fmt(dice.table.lastRolled, {
			name: dice.bots.bot0,
			dice: rollEvent.dice.join(", "),
		});
		const turn = String(screen.getByTestId("dice-turn").props.children);
		expect(announce).toHaveBeenCalledTimes(1);
		expect(announce.mock.calls[0][0]).toBe(
			`${scoreLine}. ${rollLine}. ${turn}.`,
		);
	});

	it("names one point in the singular in Dutch", () => {
		const scoreFor = messages.nl.games.dice.table.scoreFor;
		expect(fmt(plural("nl", 1, scoreFor), { category: "Enen" })).toBe(
			"1 punt bij Enen",
		);
		expect(fmt(plural("nl", 3, scoreFor), { category: "Enen" })).toBe(
			"3 punten bij Enen",
		);
	});
});
