// @vitest-environment jsdom
import {
	applyDiceAction,
	createDiceGame,
	getDiceGame,
	type ScoresheetGame,
	viewDiceGame,
} from "@arcadeclub/core/dice/engine";
import type { ScoresheetView } from "@arcadeclub/core/dice/scoresheet";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { ScoresheetTable } from "../ScoresheetTable";
import type { DiceTableBundle, DiceTableControls } from "../useDiceTable";

// The table renders here without a Convex client.
vi.mock("#/lib/games/use-presence-now", () => ({
	usePresenceNow: () => Date.now(),
}));
vi.mock("#/lib/games/coach", () => ({
	useCoach: () => ({ tip: null, dismiss() {}, skip() {} }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
	...(await original<typeof import("@tanstack/react-router")>()),
	Link: ({ children }: { children: React.ReactNode }) => (
		<a href="/">{children}</a>
	),
}));

const game = getDiceGame("yatzy") as ScoresheetGame;
const table = {
	you: 0,
	isHost: true,
	status: "playing",
	options: [],
	seats: [0, 1].map((index) => ({
		botIndex: index === 0 ? null : index,
		name: index === 0 ? "Me" : null,
		autopilot: false,
		lastSeen: null,
	})),
	session: {
		title: "Table",
		joinCode: "ABCD",
		joinMode: "open",
		locked: false,
	},
} as unknown as DiceTableBundle;

function setup(rolls: number) {
	let state = createDiceGame(game, [], 2, 0, () => 0.5);
	for (let roll = 0; roll < rolls; roll += 1) {
		state = applyDiceAction(
			game,
			[],
			state,
			0,
			{ type: "roll", keep: [] },
			() => 0.5,
		);
	}
	let view = viewDiceGame(game, [], state, 0) as ScoresheetView;
	const act = vi.fn();
	const controls = (pending: boolean) =>
		({
			act,
			pending,
			error: "",
			setAutopilot: vi.fn(),
		}) as unknown as DiceTableControls;
	const ui = (pending: boolean) => (
		<LocaleProvider initialLocale="en">
			<ScoresheetTable
				sessionId="session"
				game={game}
				table={table}
				view={view}
				controls={controls(pending)}
			/>
		</LocaleProvider>
	);
	const rendered = render(ui(false));
	return {
		act,
		rerender: (pending: boolean) => rendered.rerender(ui(pending)),
		// The server's answer to a move: the next state replaces the view.
		answer: (action: Parameters<typeof applyDiceAction>[4]) => {
			state = applyDiceAction(game, [], state, 0, action, () => 0.5);
			view = viewDiceGame(game, [], state, 0) as ScoresheetView;
			rendered.rerender(ui(false));
		},
	};
}

describe("Yatzy focus", () => {
	afterEach(cleanup);

	it("keeps focus on Roll while the roll is pending", () => {
		const { act, rerender } = setup(0);
		const roll = screen.getByRole("button", { name: "Roll" });
		roll.focus();
		fireEvent.click(roll);
		expect(act).toHaveBeenCalledWith({ type: "roll", keep: [] });
		rerender(true);
		expect(roll.hasAttribute("disabled")).toBe(false);
		expect(roll.getAttribute("aria-disabled")).toBe("true");
		expect(document.activeElement).toBe(roll);
		fireEvent.click(roll);
		expect(act).toHaveBeenCalledTimes(1);
	});

	it("moves focus to the turn status after scoring", () => {
		const { act, rerender, answer } = setup(1);
		const score = screen.getAllByRole("button", { name: /^Score \d+ in / })[0];
		score.focus();
		fireEvent.click(score);
		expect(act).toHaveBeenCalledWith(
			expect.objectContaining({ type: "score" }),
		);
		const status = document.activeElement;
		expect(status?.textContent).toBe("Your turn");
		rerender(true);
		answer(act.mock.calls[0][0]);
		// The turn passed and the score buttons are gone; focus stays on the status.
		expect(screen.queryAllByRole("button", { name: /^Score \d+ in / })).toEqual(
			[],
		);
		expect(document.activeElement).toBe(status);
		expect(status?.textContent).not.toBe("Your turn");
	});
});
