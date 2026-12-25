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
for (const game of ["cards", "dice"]) {
	for (const you of [0, null]) {
		it(`${game} only lets a seated player rematch (seat ${you})`, async () => {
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
			if (you === null)
				expect(screen.queryByTestId(`${game}-rematch`)).toBeNull();
			else {
				await fireEvent.press(screen.getByTestId(`${game}-rematch`));
				expect(rematch).toHaveBeenCalledTimes(1);
			}
		});
	}
}
it("shows Sudoku time and starts a fresh puzzle", async () => {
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
});
it("shows the backgammon score and rematch", async () => {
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
});
