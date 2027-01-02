import { FEATURES } from "@arcadeclub/core/features";
import { resultActions } from "@arcadeclub/core/game-result";
import { GAME_TYPES } from "@arcadeclub/core/games";
import { ClockWinner } from "../../beat-the-clock/room/clock-result";
import { HitsterRoomScreen } from "../../hitster/room/hitster-room-screen";

jest.mock("../../hitster/room/use-hitster-room", () => ({
	useHitsterRoom: () => ({
		seat: { participantId: "a" },
		bundle: {
			session: { _id: "s", title: "Music", hostParticipantId: "b" },
			participants: [
				{ _id: "a", displayName: "Anna", role: "player" },
				{ _id: "b", displayName: "Bob", role: "host" },
			],
			state: {
				phase: "finished",
				mode: "original",
				winnerParticipantId: "a",
				turnOrder: ["a", "b"],
				targetCards: 10,
				timelines: [],
				tokens: [],
				stealClaims: [],
				activeIndex: 0,
			},
		},
	}),
}));
jest.mock("../../party/reactions/reactions-frame", () => ({
	ReactionsFrame: ({ children }: { children: unknown }) => children,
}));

import { messages } from "@arcadeclub/core/messages";
import { fireEvent, screen } from "@testing-library/react-native";
import { renderScreen } from "../../../../test/render-screen";
import { Button } from "../../../ui/button";
import { MatchPanel } from "../../backgammon/components/match-panel";
import { EndPanel } from "../../cards/table/result-panel";
import { DiceEndPanel } from "../../dice/table/dice-end-panel";
import { PuzzleStatus } from "../../sudoku/components/puzzle-status";

jest.mock(
	"react-native-reanimated",
	() => require("../../../../test/reanimated-mock").reanimatedMock,
);
jest.mock(
	"react-native-worklets",
	() => require("../../../../test/reanimated-mock").workletsMock,
);
function shared() {
	expect(screen.getByTestId("results-winners")).toBeTruthy();
	expect(
		screen.getByText(messages.en.common.endScreen.shareResult),
	).toBeTruthy();
}
async function table(game: "cards" | "dice", you: number | null) {
	const rematch = jest.fn();
	const props = {
		table: { you, seats: [{ name: "Anna" }] } as never,
		controls: { rematch, pending: false } as never,
		winners: [0],
	};
	await renderScreen(
		game === "cards" ? (
			<EndPanel {...props} title="Anna wins" />
		) : (
			<DiceEndPanel {...props} rows={[{ seat: 0, value: "31" }]} />
		),
	);
	shared();
	if (you === null) expect(screen.queryByTestId(`${game}-rematch`)).toBeNull();
	else {
		await fireEvent.press(screen.getByTestId(`${game}-rematch`));
		expect(rematch).toHaveBeenCalledTimes(1);
	}
}
async function sudoku() {
	const start = jest.fn();
	await renderScreen(
		<PuzzleStatus status="completed" elapsed={768} onNewPuzzle={start} />,
	);
	shared();
	expect(screen.getByText(/12:48/)).toBeTruthy();
	await fireEvent.press(
		screen.getByText(messages.en.games.sudoku.game.startAnotherPuzzle),
	);
	expect(start).toHaveBeenCalledTimes(1);
}
async function backgammon() {
	const rematch = jest.fn();
	await renderScreen(
		<MatchPanel
			turn={{ off: { white: 15, black: 9 } } as never}
			winner={{ name: "Anna", color: "white" }}
			heading=""
			message={null}
			canAct={false}
			onRoll={jest.fn()}
			onEndTurn={jest.fn()}
			finishedAction={<Button label="Rematch" onPress={rematch} />}
		/>,
	);
	shared();
	expect(screen.getByText(/15 – 9/)).toBeTruthy();
	await fireEvent.press(screen.getByText("Rematch"));
	expect(rematch).toHaveBeenCalledTimes(1);
}

async function hitster() {
	await renderScreen(<HitsterRoomScreen sessionId="s" />);
	shared();
	expect(
		screen.getByText(messages.en.games.hitster.stage.waitingForPlayAgain),
	).toBeTruthy();
	expect(screen.queryByTestId("hitster-play-again")).toBeNull();
}
async function clock() {
	const playAgain = jest.fn();
	const props = {
		bundle: {
			session: { hostParticipantId: "a" },
			state: {
				phase: "finished",
				teamCount: 2,
				scores: [31, 24],
				round: 14,
				winners: [0],
				described: [],
			},
		},
		view: {
			isHost: true,
			myTeam: 0,
			name: () => "Anna",
			teamMembers: () => [],
		},
		room: { pending: null, playAgain },
	};
	await renderScreen(
		<ClockWinner
			{...(props as unknown as React.ComponentProps<typeof ClockWinner>)}
		/>,
	);
	shared();
	await fireEvent.press(screen.getByTestId("clock-play-again"));
	expect(playAgain).toHaveBeenCalledWith(false);
}
const fixtures = {
	"card-games": () => table("cards", 0),
	"dice-games": () => table("dice", 0),
	backgammon,
	sudoku,
	hitster,
	"beat-the-clock": clock,
} satisfies Record<keyof typeof resultActions, () => void | Promise<void>>;
for (const feature of FEATURES) {
	if (
		!GAME_TYPES.some((game) => game === feature.id) ||
		!feature.platforms.some((p) => p === "mobile")
	)
		continue;
	it(`${feature.id} renders its finished result and seat-appropriate actions`, async () => {
		const game = feature.id as keyof typeof fixtures;
		expect(resultActions[game]).toBe(
			game === "sudoku"
				? null
				: game === "hitster" || game === "beat-the-clock"
					? "playAgain"
					: "rematch",
		);
		await fixtures[game]();
	});
}
for (const game of ["cards", "dice"] as const)
	it(`${game} spectators cannot rematch`, () => table(game, null));
