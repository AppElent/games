import { withBackgammonDice } from "@arcadeclub/core/backgammon";
import {
	COMPUTER_COLOR,
	type LocalMatch,
	newLocalMatch,
} from "@arcadeclub/core/backgammon-local";
import { messages } from "@arcadeclub/core/messages";
import {
	act,
	fireEvent,
	render,
	renderHook,
	screen,
} from "@testing-library/react-native";
import { AccessibilityInfo, Dimensions, StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { TestInstance } from "test-renderer";
import { LocaleProvider } from "../../i18n";
import { remove, STORAGE_KEYS } from "../../storage/local-store";
import { AppearanceProvider } from "../../theme/appearance";
import { LocalGameScreen } from "../backgammon/local/local-game-screen";
import {
	clearLocalMatch,
	writeLocalMatch,
} from "../backgammon/local/local-match-store";
import { resetCoachTips, useCoach } from "./use-coach";

// The board draws with gesture and animation libraries; a plain box stands in.
jest.mock("../backgammon/board/backgammon-board", () => {
	const { View: Box } = require("react-native");
	return {
		BackgammonBoard: ({ width }: { width: number }) => (
			<Box testID="bg-board" style={{ width, height: width * 0.8 }} />
		),
	};
});

const en = messages.en;
const tipText = `${en.common.coach.label}: ${en.games.backgammon.coach.firstRoll}`;

/** iPhone SE (2nd/3rd gen): the smallest phone the app supports. */
const IPHONE_SE = { width: 375, height: 667, scale: 2, fontScale: 1 };

function renderOnSe() {
	return render(
		<LocaleProvider>
			<AppearanceProvider>
				<SafeAreaProvider
					initialMetrics={{
						frame: { x: 0, y: 0, width: 375, height: 667 },
						insets: { top: 20, left: 0, right: 0, bottom: 0 },
					}}
				>
					<LocalGameScreen mode="computer" />
				</SafeAreaProvider>
			</AppearanceProvider>
		</LocaleProvider>,
	);
}

/** A first game against the computer, White to play its first roll. */
function firstRoll(startedAt: number): LocalMatch {
	const match = newLocalMatch(startedAt, undefined, {
		color: COMPUTER_COLOR,
		strength: "normal",
	});
	return { ...match, state: withBackgammonDice(match.state, [3, 1]) };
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

describe("first-game coach on the phone", () => {
	beforeAll(() => {
		Dimensions.set({ window: IPHONE_SE, screen: IPHONE_SE });
	});
	beforeEach(() => {
		remove(STORAGE_KEYS.coach);
		clearLocalMatch("computer");
		jest.spyOn(AccessibilityInfo, "announceForAccessibility");
	});
	afterEach(() => jest.restoreAllMocks());

	it("shows the tip under the board and the dice at iPhone SE size, never over them", async () => {
		writeLocalMatch(firstRoll(1));
		await renderOnSe();

		const tip = await screen.findByTestId("coach-tip");
		expect(screen.getByText(tipText)).toBeTruthy();

		// In flow: neither the tip nor anything around it is laid over the screen.
		for (let node: TestInstance | null = tip; node; node = node.parent) {
			const style = StyleSheet.flatten(node.props.style) ?? {};
			expect(style.position).not.toBe("absolute");
		}

		// After the board and after the turn panel with the dice, in reading order.
		const order = inOrder(screen.container);
		const at = (testID: string) => order.indexOf(screen.getByTestId(testID));
		expect(at("bg-board")).toBeLessThan(at("coach-tip"));
		expect(at("bg-undo")).toBeLessThan(at("coach-tip"));
	});

	it("is read out: a polite live region on Android, an announcement on iOS", async () => {
		writeLocalMatch(firstRoll(1));
		await renderOnSe();
		await screen.findByTestId("coach-tip");
		expect(
			screen.getByTestId("coach-tip-region").props.accessibilityLiveRegion,
		).toBe("polite");
		expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
			tipText,
		);
	});

	it("goes on Got it and does not come back in a second game", async () => {
		writeLocalMatch(firstRoll(1));
		const first = await renderOnSe();
		await screen.findByTestId("coach-tip");
		await fireEvent.press(screen.getByTestId("coach-dismiss"));
		expect(screen.queryByTestId("coach-tip")).toBeNull();
		await first.unmount();

		writeLocalMatch(firstRoll(2));
		await renderOnSe();
		await act(async () => {});
		expect(screen.queryByTestId("coach-tip")).toBeNull();
	});

	it("shows no tip after Skip tips, until Show tips again", async () => {
		writeLocalMatch(firstRoll(1));
		const first = await renderOnSe();
		await screen.findByTestId("coach-tip");
		await fireEvent.press(screen.getByTestId("coach-skip"));
		expect(screen.queryByTestId("coach-tip")).toBeNull();
		await first.unmount();

		writeLocalMatch(firstRoll(2));
		await renderOnSe();
		await act(async () => {});
		expect(screen.queryByTestId("coach-tip")).toBeNull();
		await act(async () => resetCoachTips("backgammon"));
		expect(screen.getByTestId("coach-tip")).toBeTruthy();
	});

	it("shows nothing for a game the coach does not cover", async () => {
		const { result } = await renderHook(() =>
			useCoach("pesten", null, ["playCard"]),
		);
		expect(result.current.tip).toBeNull();
	});
});
