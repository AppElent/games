// @vitest-environment jsdom
import {
	type CardGame,
	createCardGame,
	getCardGame,
	viewCardGame,
} from "@arcadeclub/core/cards/engine";
import type { GinView } from "@arcadeclub/core/cards/gin";
import type { RummyView } from "@arcadeclub/core/cards/rummy";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { GinTable } from "../GinTable";
import { RummyTable } from "../RummyTable";
import type { CardTableBundle, CardTableControls } from "../useCardTable";

// The table renders here without a Convex client, so presence runs on this clock.
vi.mock("#/lib/games/use-presence-now", () => ({
	usePresenceNow: () => Date.now(),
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
	HTMLDialogElement.prototype.showModal = function showModal() {
		this.setAttribute("open", "");
	};
	HTMLDialogElement.prototype.close = function close() {
		this.removeAttribute("open");
	};
	window.matchMedia ??= ((query: string) => ({
		matches: false,
		media: query,
		addEventListener() {},
		removeEventListener() {},
	})) as typeof window.matchMedia;
	Element.prototype.scrollIntoView ??= () => {};
});

function tableOf(autopilot: boolean) {
	return {
		you: 0,
		isHost: true,
		status: "playing",
		options: [],
		seats: [0, 1].map((index) => ({
			botIndex: index === 0 ? null : index,
			name: index === 0 ? "Me" : null,
			autopilot: index === 0 && autopilot,
			lastSeen: null,
		})),
		session: {
			title: "Table",
			joinCode: "ABCD",
			joinMode: "open",
			locked: false,
		},
	} as unknown as CardTableBundle;
}

function viewOf(game: CardGame) {
	const state = createCardGame(game, [], 2);
	return viewCardGame(game, [], state, 0);
}

const HAND = ["SA#0", "S2#0", "S3#0", "H5#0", "D5#0", "C5#0", "HK#0", "C9#0"];

const tables: [string, (autopilot: boolean) => ReactElement][] = [
	[
		"jokeren",
		(autopilot) => {
			const game = getCardGame("jokeren");
			const view = {
				...(viewOf(game) as RummyView),
				phase: "play",
				turn: 0,
				hand: HAND,
			} as RummyView;
			return (
				<RummyTable
					game={game}
					table={tableOf(autopilot)}
					view={view}
					controls={controls}
				/>
			);
		},
	],
	[
		"gin-rummy",
		(autopilot) => {
			const game = getCardGame("gin-rummy");
			const view = {
				...(viewOf(game) as GinView),
				phase: "play",
				turn: 0,
				hand: HAND,
			} as GinView;
			return (
				<GinTable
					game={game}
					table={tableOf(autopilot)}
					view={view}
					controls={controls}
				/>
			);
		},
	],
];

const act = vi.fn();
const controls = {
	act,
	pending: false,
	error: "",
	setAutopilot: vi.fn(),
} as unknown as CardTableControls;

const card = () =>
	screen
		.getAllByRole("button")
		.find((button) => button.getAttribute("data-card-id") === "HK#0");

describe.each(tables)("%s hand on autopilot", (_, tableFor) => {
	afterEach(() => {
		cleanup();
		act.mockClear();
	});

	it("ignores a tap while the computer plays the seat, and selects again once it is back", () => {
		const { rerender } = render(
			<LocaleProvider initialLocale="en">{tableFor(true)}</LocaleProvider>,
		);
		const held = card();
		expect(held?.getAttribute("aria-disabled")).toBe("true");
		if (held) fireEvent.click(held);
		expect(card()?.getAttribute("aria-pressed")).toBe("false");
		expect(act).not.toHaveBeenCalled();

		rerender(
			<LocaleProvider initialLocale="en">{tableFor(false)}</LocaleProvider>,
		);
		const back = card();
		expect(back?.getAttribute("aria-disabled")).toBe("false");
		if (back) fireEvent.click(back);
		expect(card()?.getAttribute("aria-pressed")).toBe("true");
		expect(act).not.toHaveBeenCalled();
	});
});
