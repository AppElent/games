// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { gameArt } from "@arcadeclub/core/game-art";
import { messages } from "@arcadeclub/core/messages";
import { EMPTY_HISTORY } from "@arcadeclub/core/sudoku-daily";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GameCatalog } from "./GameCatalog";

vi.mock("../sudoku/daily/use-account-board", () => ({
	useAccountBoard: () => () => undefined,
}));
const account = vi.hoisted(() => ({ rows: [] as unknown[] }));
const play = vi.hoisted(() => vi.fn());
vi.mock("#/lib/i18n", () => ({ useMessages: () => messages.en }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("convex/react", () => ({
	useConvexAuth: () => ({ isAuthenticated: account.rows.length > 0 }),
	useQuery: () => account.rows,
	useQueries: () => ({}),
}));
vi.mock("../sudoku/daily/use-sudoku-daily", () => ({
	useSudokuDaily: () => ({
		today: "2026-12-16",
		history: EMPTY_HISTORY,
		signedIn: false,
	}),
	useDailyCopy: () => ({ locale: "en", sudoku: messages.en.games.sudoku }),
	useDailyBoard: () => null,
	usePlayDaily: () => ({ play }),
}));
afterEach(() => {
	cleanup();
	account.rows = [];
	vi.unstubAllGlobals();
});
it("offers the three starts, then remembers dismissal and hides empty Continue", () => {
	const values = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => values.get(key),
		setItem: (key: string, value: string) => values.set(key, value),
	});
	const view = render(<GameCatalog />);
	expect(screen.getAllByRole("heading").map((x) => x.textContent)).toEqual([
		"New here?",
		"Today",
		"Party night",
		"At the table",
		"Solo and duels",
	]);
	fireEvent.click(screen.getByText("Five quiet minutes"));
	expect(play).toHaveBeenCalledWith("2026-12-16");
	fireEvent.click(screen.getByText(/Hide this/));
	view.unmount();
	const { container } = render(<GameCatalog />);
	expect(screen.queryByText("New here?")).toBeNull();
	for (const [id, art] of Object.entries(gameArt)) {
		const cards = container.querySelectorAll<HTMLElement>(
			`[data-game="${id}"]`,
		);
		expect(cards.length).toBeGreaterThan(0);
		for (const card of cards) {
			expect(card.classList.contains("club-catalog-card")).toBe(true);
			expect(card.style.getPropertyValue("--game-hue")).toMatch(/var\(--club-/);
			expect(
				decodeURIComponent(card.querySelector("img")?.src ?? ""),
			).toContain(art);
		}
	}
});
it("keeps card text above AA contrast on both surfaces", () => {
	const css = readFileSync("src/styles.css", "utf8");
	function luminance(hex: string) {
		const [r, g, b] =
			hex.match(/../g)?.map((v) => {
				const x = parseInt(v, 16) / 255;
				return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
			}) ?? [];
		return r * 0.2126 + g * 0.7152 + b * 0.0722;
	}
	const colors = (key: string) =>
		Array.from(
			css.matchAll(new RegExp(`--club-${key}: #([a-f0-9]{6})`, "gi")),
			(match) => luminance(match[1]),
		);
	for (const theme of [0, 1])
		for (const bg of ["surface", "surface-hover", "surface-pressed"])
			for (const fg of ["text", "muted"]) {
				const a = colors(bg)[theme],
					b = colors(fg)[theme];
				expect(
					(Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
					fg + bg,
				).toBeGreaterThanOrEqual(4.5);
			}
});

it("orders open games, expands beyond three, and retires the starter after three distinct finishes", () => {
	const values = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => values.get(key),
		setItem: (key: string, value: string) => values.set(key, value),
	});
	account.rows = Array.from({ length: 7 }, (_, i) => ({
		session: {
			_id: String(i),
			gameType: "chess",
			title: `Match ${i}`,
			_creationTime: i,
			status: i < 3 ? "completed" : "active",
		},
		participant: { _id: "p" },
	}));
	const view = render(<GameCatalog />);
	expect(screen.queryByText("New here?")).toBeNull();
	expect(screen.getAllByText(/Match /).map((node) => node.textContent)).toEqual(
		["Match 6", "Match 5", "Match 4"],
	);
	fireEvent.click(screen.getByText("See all"));
	expect(screen.getByText("Match 3").closest("a")?.href).toContain("/chess/3");
	view.unmount();
	account.rows = [];
	render(<GameCatalog />);
	expect(screen.queryByText("New here?")).toBeNull();
	expect(screen.queryByText("Continue")).toBeNull();
});
