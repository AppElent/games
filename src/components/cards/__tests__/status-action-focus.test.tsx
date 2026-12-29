// @vitest-environment jsdom
import {
	applyCardAction,
	createCardGame,
	getCardGame,
	viewCardGame,
} from "@arcadeclub/core/cards/engine";
import type { SheddingView } from "@arcadeclub/core/cards/shedding";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { SheddingTable } from "../SheddingTable";
import type { CardTableBundle, CardTableControls } from "../useCardTable";

// The table renders here without a Convex client, so presence runs on this clock.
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

beforeAll(() => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	// jsdom has no animations or scrolling; the table's card flights use both.
	Element.prototype.getAnimations ??= () => [];
	Element.prototype.animate ??= () =>
		({ finished: Promise.resolve() }) as unknown as Animation;
	Element.prototype.scrollBy ??= () => {};
	window.matchMedia ??= ((query: string) => ({
		matches: false,
		media: query,
		addEventListener() {},
		removeEventListener() {},
	})) as typeof window.matchMedia;
});

describe("Pesten status actions keep keyboard focus", () => {
	afterEach(cleanup);

	it("moves focus to the turn status after Draw", async () => {
		const game = getCardGame("pesten");
		let state = createCardGame(game, [], 2, () => 0.5, 0);
		const view = () => viewCardGame(game, [], state, 0) as SheddingView;
		expect(view().canDraw).toBe(true);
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
		} as unknown as CardTableBundle;
		const controls = (pending: boolean) =>
			({
				act: vi.fn(),
				pending,
				error: "",
				setAutopilot: vi.fn(),
			}) as unknown as CardTableControls;
		const screenFor = (pending: boolean) => (
			<LocaleProvider initialLocale="en">
				<SheddingTable
					sessionId="session"
					game={game}
					table={table}
					view={view()}
					controls={controls(pending)}
				/>
			</LocaleProvider>
		);

		const { container, rerender } = render(screenFor(false));
		const draw = container.querySelector<HTMLButtonElement>(
			".table-actions button",
		);
		expect(draw).not.toBeNull();
		draw?.focus();
		fireEvent.click(draw as HTMLButtonElement);

		// While the draw is on its way, the button keeps focus.
		rerender(screenFor(true));
		expect(draw?.getAttribute("aria-disabled")).toBe("true");
		expect(document.activeElement).toBe(draw);

		// The server's answer: the card is drawn and Draw is gone.
		state = applyCardAction(game, [], state, 0, { type: "draw" }, () => 0.5);
		rerender(screenFor(false));
		await act(async () => {});
		expect(draw?.isConnected).toBe(false);
		expect(document.activeElement).toBe(
			container.querySelector(".status-line"),
		);
	});
});
