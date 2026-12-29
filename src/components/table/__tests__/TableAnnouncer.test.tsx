// @vitest-environment jsdom
import type { CardEvent } from "@arcadeclub/core/cards/events";
import {
	applyDiceAction,
	createDiceGame,
	getDiceGame,
	type ScoresheetGame,
	viewDiceGame,
} from "@arcadeclub/core/dice/engine";
import type { ScoresheetView } from "@arcadeclub/core/dice/scoresheet";
import { act, cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { TurnStatus } from "#/components/cards/Table";
import type {
	CardTableBundle,
	CardTableControls,
} from "#/components/cards/useCardTable";
import { ScoresheetTable } from "#/components/dice/ScoresheetTable";
import type {
	DiceTableBundle,
	DiceTableControls,
} from "#/components/dice/useDiceTable";
import { LocaleProvider } from "#/lib/i18n";
import {
	ANNOUNCE_SETTLE_MS,
	announcementText,
	queueNews,
	TableAnnouncer,
} from "../TableAnnouncer";

// The tables render here without a Convex client, so presence runs on this clock.
vi.mock("#/lib/games/use-presence-now", () => ({
	usePresenceNow: () => Date.now(),
}));

// First-game tips ask Convex about finished games; the announcer does not need them.
vi.mock("#/lib/games/coach", () => ({
	useCoach: () => ({ tip: null, dismiss() {}, skip() {} }),
}));

vi.mock("@tanstack/react-router", async (original) => ({
	...(await original<typeof import("@tanstack/react-router")>()),
	Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));

beforeAll(() => {
	window.matchMedia ??= ((query: string) => ({
		matches: false,
		media: query,
		addEventListener() {},
		removeEventListener() {},
	})) as typeof window.matchMedia;
});

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

const settle = () =>
	act(() => {
		vi.advanceTimersByTime(ANNOUNCE_SETTLE_MS);
	});

const spoken = (container: HTMLElement) =>
	container.querySelector('[data-testid="table-announcer"]')?.textContent ?? "";

/** You in seat 0 and a computer player in seat 1. */
function seats() {
	return [
		{ botIndex: null, name: "Me", autopilot: false, lastSeen: null },
		{ botIndex: 1, name: null, autopilot: false, lastSeen: null },
	];
}

describe("announcementText", () => {
	it("speaks the moves before the turn, each as a sentence", () => {
		expect(announcementText(["You scored 0 in Ones"], "Anna is rolling")).toBe(
			"You scored 0 in Ones. Anna is rolling.",
		);
		expect(
			announcementText(["You play the three of clubs."], "Your turn"),
		).toBe("You play the three of clubs. Your turn.");
	});

	it("leaves out a turn that did not change", () => {
		expect(announcementText(["Anna rolled 3, 3, 5"], null)).toBe(
			"Anna rolled 3, 3, 5.",
		);
	});
});

describe("queueNews", () => {
	it("keeps every move that lands before the table speaks", () => {
		expect(queueNews(["Anna rolled 1"], "Anna rolled 2")).toEqual([
			"Anna rolled 1",
			"Anna rolled 2",
		]);
	});

	it("replaces a line that the next one repeats and adds to", () => {
		expect(
			queueNews(["Anna plays the two."], "Anna plays the two. You take two."),
		).toEqual(["Anna plays the two. You take two."]);
	});

	it("keeps the same line twice: two identical rolls are two moves", () => {
		expect(queueNews(["Anna rolled 6, 6"], "Anna rolled 6, 6")).toEqual([
			"Anna rolled 6, 6",
			"Anna rolled 6, 6",
		]);
	});
});

describe("TableAnnouncer", () => {
	it("stays quiet about what was on the table when it opened", () => {
		const { container } = render(
			<TableAnnouncer
				news={{ seq: 4, text: "Anna rolled" }}
				turn="Your turn"
			/>,
		);
		settle();
		expect(spoken(container)).toBe("");
	});

	it("reads out quick computer moves together, then the turn", () => {
		const { container, rerender } = render(
			<TableAnnouncer news={null} turn="Your turn" />,
		);
		rerender(
			<TableAnnouncer
				news={{ seq: 1, text: "You scored 0 in Ones" }}
				turn="Anna is rolling"
			/>,
		);
		settle();
		expect(spoken(container)).toBe("You scored 0 in Ones. Anna is rolling.");

		// Three rolls well inside the settle time, then the score that ends the turn.
		for (const [seq, text] of [
			[2, "Anna rolled 1, 2, 3, 4, 5"],
			[3, "Anna rolled 1, 1, 3, 4, 6"],
			[4, "Anna rolled 1, 1, 1, 2, 6"],
		] as const) {
			rerender(<TableAnnouncer news={{ seq, text }} turn="Anna is rolling" />);
			act(() => {
				vi.advanceTimersByTime(ANNOUNCE_SETTLE_MS / 3);
			});
		}
		rerender(
			<TableAnnouncer
				news={{ seq: 5, text: "Anna scored 3 in Ones" }}
				turn="Your turn"
			/>,
		);
		settle();
		expect(spoken(container)).toBe(
			"Anna rolled 1, 2, 3, 4, 5. Anna rolled 1, 1, 3, 4, 6. Anna rolled 1, 1, 1, 2, 6. Anna scored 3 in Ones. Your turn.",
		);
	});
});

describe("card table", () => {
	it("speaks the play before whose turn it is", () => {
		const table = {
			you: 0,
			isHost: true,
			status: "playing",
			options: [],
			seats: seats(),
			session: {
				title: "Table",
				joinCode: "ABCD",
				joinMode: "open",
				locked: false,
			},
		} as unknown as CardTableBundle;
		const controls = {
			act: vi.fn(),
			pending: false,
			error: "",
			setAutopilot: vi.fn(),
		} as unknown as CardTableControls;
		const status = (events: CardEvent[], turn: number) => (
			<LocaleProvider initialLocale="en">
				<TurnStatus
					table={table}
					controls={controls}
					events={events}
					turn={turn}
					live
					mine={turn === 0}
					hint={null}
				/>
			</LocaleProvider>
		);
		const deal: CardEvent = { seq: 1, type: "deal", round: 1 };
		const { container, rerender } = render(status([deal], 0));

		rerender(
			status([deal, { seq: 2, type: "play", seat: 0, card: "3C" as never }], 1),
		);
		settle();
		const ticker = container.querySelector(".ticker")?.textContent ?? "";
		const turnLine = container.querySelector(".status-line")?.textContent ?? "";
		expect(ticker).not.toBe("");
		expect(turnLine).not.toBe("");
		expect(spoken(container)).toBe(announcementText([ticker], turnLine));
		// The visible lines no longer race the announcer.
		expect(container.querySelector(".ticker")?.hasAttribute("aria-live")).toBe(
			false,
		);
		expect(
			container.querySelector(".status-line")?.hasAttribute("aria-live"),
		).toBe(false);
	});
});

describe("dice table", () => {
	it("speaks the score before whose turn it is", () => {
		const game = getDiceGame("yatzy") as ScoresheetGame;
		const table = {
			you: 0,
			isHost: true,
			status: "playing",
			options: [],
			seats: seats(),
			session: {
				title: "Table",
				joinCode: "ABCD",
				joinMode: "open",
				locked: false,
			},
		} as unknown as DiceTableBundle;
		const controls = {
			act: vi.fn(),
			pending: false,
			error: "",
			setAutopilot: vi.fn(),
		} as unknown as DiceTableControls;
		const random = () => 0;
		let state = createDiceGame(game, [], 2, 0, random);
		const screenFor = (current: typeof state) => (
			<LocaleProvider initialLocale="en">
				<ScoresheetTable
					sessionId="s1"
					game={game}
					table={table}
					view={viewDiceGame(game, [], current, 0) as ScoresheetView}
					controls={controls}
				/>
			</LocaleProvider>
		);
		state = applyDiceAction(
			game,
			[],
			state,
			0,
			{ type: "roll", keep: [] },
			random,
		);
		const { container, rerender } = render(screenFor(state));

		state = applyDiceAction(
			game,
			[],
			state,
			0,
			{ type: "score", category: "ones" },
			random,
		);
		rerender(screenFor(state));
		settle();
		const turnLine = container.querySelector(".dice-status")?.textContent ?? "";
		expect(turnLine).not.toMatch(/your turn/i);
		const text = spoken(container);
		expect(text).toMatch(/ones/i);
		expect(text.endsWith(`${turnLine}.`)).toBe(true);
		expect(text.indexOf(turnLine)).toBeGreaterThan(text.search(/ones/i));
		expect(
			container.querySelector(".dice-status")?.hasAttribute("aria-live"),
		).toBe(false);
	});
});
