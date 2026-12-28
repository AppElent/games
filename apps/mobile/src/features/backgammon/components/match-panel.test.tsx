import { createInitialBackgammonState } from "@arcadeclub/core/backgammon";
import { messages } from "@arcadeclub/core/messages";
import { fireEvent, screen } from "@testing-library/react-native";
import { renderScreen } from "../../../../test/render-screen";
import { MatchPanel } from "./match-panel";

const copy = messages.en.games.backgammon;
const turn = {
	...createInitialBackgammonState(),
	activeColor: "black" as const,
};

function panel(cube: Parameters<typeof MatchPanel>[0]["cube"], canAct = true) {
	return (
		<MatchPanel
			turn={turn}
			winner={null}
			heading={copy.board.blackToMove}
			message={null}
			canAct={canAct}
			onRoll={jest.fn()}
			onEndTurn={jest.fn()}
			finishedAction={null}
			cube={cube}
		/>
	);
}

describe("match panel with the doubling cube", () => {
	it("shows the stake and offers a double beside the roll", async () => {
		const onDouble = jest.fn();
		await renderScreen(panel({ value: 2, owner: "black", onDouble }));
		expect(screen.getByTestId("bg-cube").props.children).toBe(
			"Cube 2 · Black owns it",
		);
		expect(screen.getByTestId("bg-roll")).toBeTruthy();
		await fireEvent.press(screen.getByTestId("bg-double"));
		expect(onDouble).toHaveBeenCalledTimes(1);
		expect(screen.getByText("Double to 4")).toBeTruthy();
	});

	it("asks for take or pass instead of the roll while a double waits", async () => {
		const onTake = jest.fn();
		const onPass = jest.fn();
		await renderScreen(panel({ value: 1, onTake, onPass }, false));
		expect(screen.getByTestId("bg-cube").props.children).toBe(
			"Cube 1 · in the middle",
		);
		expect(screen.queryByTestId("bg-roll")).toBeNull();
		await fireEvent.press(screen.getByTestId("bg-take"));
		await fireEvent.press(screen.getByTestId("bg-pass"));
		expect(onTake).toHaveBeenCalledTimes(1);
		expect(onPass).toHaveBeenCalledTimes(1);
	});

	it("shows nothing of the cube in a game without it", async () => {
		await renderScreen(panel(undefined));
		expect(screen.queryByTestId("bg-cube")).toBeNull();
		expect(screen.queryByTestId("bg-double")).toBeNull();
	});
});
