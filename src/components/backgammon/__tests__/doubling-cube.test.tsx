// @vitest-environment jsdom
import { createInitialBackgammonState } from "@arcadeclub/core/backgammon";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { BackgammonBoard, type BackgammonBoardCube } from "../BackgammonBoard";
import { BackgammonCubeAnswer } from "../BackgammonCubeAnswer";

function board(cube?: BackgammonBoardCube) {
	return render(
		<LocaleProvider initialLocale="en">
			<BackgammonBoard
				state={createInitialBackgammonState()}
				interactive
				canRoll
				canEndTurn={false}
				options={{
					showNumbers: false,
					autoCombine: false,
					autoSwitchTurn: false,
				}}
				onPlan={vi.fn()}
				onRoll={vi.fn()}
				cube={cube}
			/>
		</LocaleProvider>,
	);
}

describe("BackgammonBoard doubling cube", () => {
	afterEach(cleanup);

	it("shows the stake and offers a double before the roll", () => {
		const onDouble = vi.fn();
		const { getByTestId } = board({ value: 2, owner: "white", onDouble });
		expect(getByTestId("bg-cube").textContent).toContain(
			"Cube 2 · White owns it",
		);
		fireEvent.click(getByTestId("bg-double"));
		expect(onDouble).toHaveBeenCalledTimes(1);
		expect(getByTestId("bg-double").textContent).toBe("Double to 4");
	});

	it("offers take and pass only to the player answering", () => {
		const onTake = vi.fn();
		const onPass = vi.fn();
		const { getByTestId, queryByTestId, rerender } = board({
			value: 1,
			onTake,
			onPass,
		});
		fireEvent.click(getByTestId("bg-take"));
		fireEvent.click(getByTestId("bg-pass"));
		expect(onTake).toHaveBeenCalledTimes(1);
		expect(onPass).toHaveBeenCalledTimes(1);
		rerender(
			<LocaleProvider initialLocale="en">
				<BackgammonBoard
					state={createInitialBackgammonState()}
					interactive={false}
					canRoll={false}
					canEndTurn={false}
					options={{
						showNumbers: false,
						autoCombine: false,
						autoSwitchTurn: false,
					}}
					onPlan={vi.fn()}
					cube={{ value: 1 }}
				/>
			</LocaleProvider>,
		);
		expect(queryByTestId("bg-take")).toBeNull();
		expect(queryByTestId("bg-double")).toBeNull();
	});

	it("holds the cube buttons while a cube call is on its way", () => {
		const onTake = vi.fn();
		const onPass = vi.fn();
		const { getByTestId } = board({ value: 1, onTake, onPass, busy: true });
		expect((getByTestId("bg-take") as HTMLButtonElement).disabled).toBe(true);
		expect((getByTestId("bg-pass") as HTMLButtonElement).disabled).toBe(true);
		fireEvent.click(getByTestId("bg-pass"));
		expect(onPass).not.toHaveBeenCalled();
	});

	it("draws no cube in a game without it", () => {
		const { queryByTestId } = board();
		expect(queryByTestId("bg-cube")).toBeNull();
	});
});

describe("BackgammonCubeAnswer", () => {
	afterEach(cleanup);

	function answer(cube?: BackgammonBoardCube) {
		return render(
			<LocaleProvider initialLocale="en">
				<BackgammonCubeAnswer cube={cube} />
			</LocaleProvider>,
		);
	}

	it("gives the answering player full-size take and pass on a portrait or landscape touch screen", () => {
		const onTake = vi.fn();
		const onPass = vi.fn();
		const { getByTestId } = answer({ value: 2, onTake, onPass });
		const row = getByTestId("bg-cube-answer").className;
		expect(row).toContain("portrait:max-lg:flex");
		expect(row).toContain("landscape:max-lg:pointer-coarse:flex");
		expect(getByTestId("bg-take-touch").className).toContain("min-h-12");
		fireEvent.click(getByTestId("bg-take-touch"));
		fireEvent.click(getByTestId("bg-pass-touch"));
		expect(onTake).toHaveBeenCalledTimes(1);
		expect(onPass).toHaveBeenCalledTimes(1);
	});

	it("holds both while a cube call is on its way", () => {
		const onPass = vi.fn();
		const { getByTestId } = answer({
			value: 2,
			onTake: vi.fn(),
			onPass,
			busy: true,
		});
		fireEvent.click(getByTestId("bg-pass-touch"));
		expect(onPass).not.toHaveBeenCalled();
		expect((getByTestId("bg-take-touch") as HTMLButtonElement).disabled).toBe(
			true,
		);
	});

	it("shows nothing to a player with no double to answer", () => {
		const { queryByTestId } = answer({ value: 2, onDouble: vi.fn() });
		expect(queryByTestId("bg-cube-answer")).toBeNull();
	});
});
