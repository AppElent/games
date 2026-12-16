// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { gameArt } from "@arcadeclub/core/game-art";
import { messages } from "@arcadeclub/core/messages";
import { EMPTY_HISTORY } from "@arcadeclub/core/sudoku-daily";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GameCatalog } from "./GameCatalog";

vi.mock("../sudoku/daily/use-account-board", () => ({
	useAccountBoard: () => () => undefined,
}));
const stored = vi.hoisted(() => ({
	seats: [] as unknown[],
	bundle: null as unknown,
	own: null as unknown,
}));
vi.mock("#/lib/games/seat", () => ({ tabSeats: () => stored.seats }));
vi.mock("#/lib/games/sessions", () => ({ useGuestId: () => "guest" }));
const account = vi.hoisted(() => ({ rows: [] as unknown[] }));
const play = vi.hoisted(() => vi.fn());
vi.mock("#/lib/i18n", () => ({ useMessages: () => messages.en }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("convex/react", () => ({
	useConvexAuth: () => ({ isAuthenticated: account.rows.length > 0 }),
	useQuery: () => account.rows,
	useQueries: (
		// Only the ownership checks send the guest's proof.
		requests: Record<string, { args: { guestId?: string } }>,
	) =>
		requests.s1
			? { s1: requests.s1.args.guestId ? stored.own : stored.bundle }
			: {},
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
beforeEach(() => {
	const values = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => values.get(key),
		setItem: (key: string, value: string) => values.set(key, value),
	});
});
afterEach(() => {
	cleanup();
	account.rows = [];
	stored.seats = [];
	stored.bundle = null;
	stored.own = null;
	vi.unstubAllGlobals();
});
it("offers the three starts, then remembers dismissal and hides empty Continue", () => {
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

const room = {
	_id: "s1",
	gameType: "hitster",
	title: "Friday night",
	status: "active",
	hostParticipantId: "old",
	_creationTime: 100,
};
it("resumes the signed-in player's seat instead of another account's stored host seat", () => {
	stored.seats = [{ sessionId: "s1", participantId: "old" }];
	stored.bundle = {
		session: room,
		participants: [{ _id: "old" }, { _id: "current" }],
	};
	account.rows = [{ session: room, participant: { _id: "current" } }];
	render(<GameCatalog />);
	fireEvent.click(screen.getByText(/Hide this/));
	expect(screen.getByText("Friday night").closest("a")?.href).toContain(
		"/hitster/s1/play?participantId=current",
	);
});
it("does not offer a stale public seat without proof of ownership", () => {
	stored.seats = [{ sessionId: "s1", participantId: "old" }];
	stored.bundle = { session: room, participants: [{ _id: "old" }] };
	render(<GameCatalog />);
	fireEvent.click(screen.getByText(/Hide this/));
	expect(screen.queryByText("Friday night")).toBeNull();
});
it.each([
	["offers this browser's own puzzle", { state: {} }, "/sudoku/s1"],
	["hides another account's puzzle left in this browser", null, undefined],
])("%s", (_, own, href) => {
	localStorage.setItem(
		"arcade-club.sudoku.sessions",
		JSON.stringify([{ sessionId: "s1" }]),
	);
	stored.own = own;
	stored.bundle = {
		session: { ...room, gameType: "sudoku" },
		participants: [{ _id: "old" }],
	};
	render(<GameCatalog />);
	fireEvent.click(screen.getByText(/Hide this/));
	const link = screen.queryByText("Friday night")?.closest("a");
	expect(link?.getAttribute("href")).toBe(href);
});
it.each([
	["card-games", "cards"],
	["dice-games", "dice"],
])("resumes a guest %s table in a new tab", (gameType, route) => {
	const key = "arcade-club.cards.s1";
	vi.stubGlobal("localStorage", {
		[key]: "stored",
		getItem: (k: string) =>
			k === key
				? JSON.stringify({ participantId: "guest-seat", seatSecret: "claim" })
				: null,
		setItem: vi.fn(),
	});
	stored.own = "guest-seat";
	stored.bundle = {
		session: { ...room, gameType },
		participants: [{ _id: "guest-seat" }],
	};
	render(<GameCatalog />);
	fireEvent.click(screen.getByText(/Hide this/));
	expect(screen.getByText("Friday night").closest("a")?.href).toContain(
		`/${route}/table/s1`,
	);
});
