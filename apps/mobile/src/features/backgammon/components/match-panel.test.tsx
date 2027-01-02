import { createInitialBackgammonState } from "@arcadeclub/core/backgammon";
import { messages } from "@arcadeclub/core/messages";
import { fireEvent, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Dimensions } from "react-native";
import { renderScreen } from "../../../../test/render-screen";
import { MatchPanel } from "./match-panel";

const copy = messages.en.games.backgammon;
const turn = {
	...createInitialBackgammonState(),
	activeColor: "black" as const,
};

function panel(
	cube: Parameters<typeof MatchPanel>[0]["cube"],
	canAct = true,
	message: string | null = null,
	winner: Parameters<typeof MatchPanel>[0]["winner"] = null,
) {
	return (
		<MatchPanel
			turn={turn}
			winner={winner}
			heading={copy.board.blackToMove}
			message={message}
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

describe("match panel actions on a landscape phone", () => {
	const HINT = "Roll the dice to start your turn.";

	const initial = Dimensions.get("window");

	function screenOf(width: number, height: number, fontScale: number) {
		const window = { width, height, fontScale, scale: 3 };
		Dimensions.set({ window, screen: window });
	}

	/** Whether the actions row comes before the message in the panel. */
	function actionsBeforeMessage() {
		const actions = screen.getByTestId("bg-actions");
		const message = screen.getByText(HINT);
		const siblings = actions.parent?.children ?? [];
		return siblings.indexOf(actions) < siblings.indexOf(message);
	}

	afterEach(() => Dimensions.set({ window: initial, screen: initial }));

	it("puts Roll and Double above the wrapping text at large text sizes", async () => {
		screenOf(932, 430, 2);
		await renderScreen(panel({ value: 1, onDouble: jest.fn() }, true, HINT));
		expect(screen.getByTestId("bg-roll")).toBeTruthy();
		expect(actionsBeforeMessage()).toBe(true);
	});

	it("keeps the actions under the text at the default size", async () => {
		screenOf(932, 430, 1);
		await renderScreen(panel({ value: 1, onDouble: jest.fn() }, true, HINT));
		expect(actionsBeforeMessage()).toBe(false);
	});

	it("keeps the actions under the text in portrait at large text sizes", async () => {
		screenOf(430, 932, 2);
		await renderScreen(panel({ value: 1, onDouble: jest.fn() }, true, HINT));
		expect(actionsBeforeMessage()).toBe(false);
	});
});

describe("match panel with VoiceOver", () => {
	it.each([null, "Anna passed. You win 2 points."])(
		"queues the winner once when play ends (%s)",
		async (message) => {
			const announce = jest
				.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
				.mockImplementation(() => {});
			try {
				const cube = message ? { value: 2 } : undefined;
				const view = await renderScreen(panel(cube));
				announce.mockClear();
				const finished = () =>
					panel(cube, false, message, {
						name: "Bob",
						color: "black",
						isYou: true,
					});
				await view.rerender(finished());
				await view.rerender(finished());
				expect(announce.mock.calls).toEqual([
					[copy.waitingRoom.youWon, { queue: true }],
					...(message ? [[message, { queue: true }]] : []),
				]);
			} finally {
				announce.mockRestore();
			}
		},
	);

	it("reads a new message on iOS once, and not the one it opens with", async () => {
		const announce = jest
			.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
			.mockImplementation(() => {});
		announce.mockClear();
		const view = await renderScreen(panel(undefined, true, null));
		expect(announce).not.toHaveBeenCalled();
		await view.rerender(panel(undefined, true, "Point 1 is blocked."));
		await view.rerender(panel(undefined, true, "Point 1 is blocked."));
		expect(announce.mock.calls).toEqual([
			["Point 1 is blocked.", { queue: true }],
		]);
		announce.mockRestore();
	});
});
