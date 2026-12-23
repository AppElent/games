// @vitest-environment jsdom
import { messages } from "@arcadeclub/core/messages";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { SudokuHowToPlay } from "../SudokuHowToPlay";

const rules = messages.nl.games.sudoku.rules;

afterEach(cleanup);

describe("Sudoku's How to play", () => {
	it("holds the goal, a move, the end and every game type", () => {
		render(
			<LocaleProvider initialLocale="nl">
				<SudokuHowToPlay />
			</LocaleProvider>,
		);
		expect(screen.getByText(messages.nl.common.home.rules)).toBeTruthy();
		for (const line of [
			rules.goal,
			rules.turn.select,
			rules.end.solved,
			...Object.values(rules.variants),
		]) {
			expect(screen.getByText(line)).toBeTruthy();
		}
	});
});
