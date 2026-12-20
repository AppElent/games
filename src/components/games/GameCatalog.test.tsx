// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import {
	COMPUTER_COLOR,
	newLocalMatch,
} from "@arcadeclub/core/backgammon-local";
import { gameArt } from "@arcadeclub/core/game-art";
import { messages } from "@arcadeclub/core/messages";
import { EMPTY_HISTORY } from "@arcadeclub/core/sudoku-daily";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameCatalog } from "./GameCatalog";

const stored = vi.hoisted(() => ({
	seats: [] as unknown[],
	bundle: null as unknown,
	own: null as unknown,
	/** What `sudoku.ownSessions` proves to be the caller's. */
	puzzles: [] as { _id: string }[],
	/** The guest's dailies that moved to the signed-in account. */
	moved: [] as string[],
}));
const account = vi.hoisted(() => ({
	rows: [] as unknown[] | undefined,
	signedIn: false,
	loading: false,
}));
/** The ids each ownership check asked for. */
const asked = vi.hoisted(() => ({ puzzles: [] as string[][] }));
vi.mock("../sudoku/daily/use-account-board", () => ({
	useAccountBoard: () => (id: string) =>
		account.signedIn && stored.moved.includes(id) ? {} : undefined,
}));
vi.mock("#/lib/games/seat", () => ({ tabSeats: () => stored.seats }));
vi.mock("#/lib/games/sessions", () => ({ useGuestId: () => "guest" }));
const play = vi.hoisted(() => vi.fn());
const cancelGame = vi.hoisted(() => vi.fn());
vi.mock("#/lib/i18n", () => ({ useMessages: () => messages.en }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("convex/react", async () => {
	const { getFunctionName } = await import("convex/server");
	return {
		useMutation: () => cancelGame,
		useConvexAuth: () => ({
			isAuthenticated: account.signedIn,
			isLoading: account.loading,
		}),
		useQuery: (
			query: Parameters<typeof getFunctionName>[0],
			args: "skip" | { sessionIds?: string[] },
		) => {
			if (args === "skip") return undefined;
			if (getFunctionName(query) !== "sudoku:ownSessions") return account.rows;
			const ids = args.sessionIds ?? [];
			asked.puzzles.push(ids);
			return stored.puzzles.filter(({ _id }) => ids.includes(_id));
		},
		useQueries: (
			// Only the ownership checks send the guest's proof.
			requests: Record<string, { args: { guestId?: string } }>,
		) =>
			requests.s1
				? { s1: requests.s1.args.guestId ? stored.own : stored.bundle }
				: {},
	};
});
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
		removeItem: (key: string) => values.delete(key),
	});
});
afterEach(() => {
	cleanup();
	account.rows = [];
	account.signedIn = false;
	account.loading = false;
	asked.puzzles = [];
	stored.puzzles = [];
	stored.moved = [];
	stored.seats = [];
	stored.bundle = null;
	stored.own = null;
	cancelGame.mockReset();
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
	account.signedIn = true;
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
	account.signedIn = true;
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
/** Puzzles in this browser's own list, as `ownSessions` would return them. */
function browserPuzzles(...ids: string[]) {
	localStorage.setItem(
		"arcade-club.sudoku.sessions",
		JSON.stringify(ids.map((sessionId) => ({ sessionId }))),
	);
	return ids.map((_id) => ({
		_id,
		_creationTime: 100,
		gameType: "sudoku",
		status: "active",
		title: `Puzzle ${_id}`,
	}));
}
function listedPuzzles() {
	const hide = screen.queryByText(/Hide this/);
	if (hide) fireEvent.click(hide);
	return screen
		.queryAllByText(/^Puzzle /)
		.map((node) => node.closest("a")?.getAttribute("href"));
}
it.each([
	["signed out", false],
	["signed in", true],
])("offers a guest's own puzzle %s", (_, signedIn) => {
	account.signedIn = signedIn;
	stored.puzzles = browserPuzzles("s1");
	// The tab that started the puzzle also remembers a seat in it.
	stored.seats = [{ sessionId: "s1", participantId: "old" }];
	render(<GameCatalog />);
	expect(listedPuzzles()).toEqual(["/sudoku/s1"]);
});
/** One open and three finished puzzles of an account, left in this browser. */
function accountPuzzles() {
	return browserPuzzles("a", "b", "c", "d").map((session, i) => ({
		session: { ...session, status: i ? "completed" : "active" },
		participant: { _id: "p" },
	}));
}
describe.each([
	["signed out", false],
	["on another account", true],
])("someone else's puzzles, %s", (_, signedIn) => {
	it("stay out of Continue and count as no finish", () => {
		accountPuzzles();
		account.signedIn = signedIn;
		render(<GameCatalog />);
		expect(asked.puzzles.at(-1)).toEqual(["a", "b", "c", "d"]);
		expect(screen.getByText("New here?")).toBeTruthy();
		// Before `listedPuzzles` dismisses the starter and overwrites this.
		expect(localStorage.getItem("arcade-club.welcome")).toBeUndefined();
		expect(listedPuzzles()).toEqual([]);
	});
	it("leave Continue when their owner does", () => {
		account.rows = accountPuzzles();
		account.signedIn = true;
		const view = render(<GameCatalog />);
		expect(listedPuzzles()).toEqual(["/sudoku/a"]);
		expect(asked.puzzles).toEqual([]);
		account.signedIn = signedIn;
		account.rows = signedIn ? [] : undefined;
		view.rerender(<GameCatalog />);
		expect(listedPuzzles()).toEqual([]);
	});
});
it("checks only the puzzles the account does not list", () => {
	const [listed, guests] = browserPuzzles("a", "g");
	account.signedIn = true;
	account.rows = [{ session: listed, participant: { _id: "p" } }];
	stored.puzzles = [listed, guests];
	render(<GameCatalog />);
	expect(listedPuzzles()).toEqual(["/sudoku/a", "/sudoku/g"]);
	expect(new Set(asked.puzzles.flat())).toEqual(new Set(["g"]));
});
it("never shows a daily that moved to the account while sign-in loads", () => {
	stored.puzzles = browserPuzzles("s1");
	stored.moved = ["s1"];
	stored.seats = [{ sessionId: "s1", participantId: "old" }];
	stored.own = "old";
	stored.bundle = {
		session: { ...room, gameType: "sudoku", title: "Puzzle s1" },
		participants: [{ _id: "old" }],
	};
	account.loading = true;
	const view = render(<GameCatalog />);
	expect(listedPuzzles()).toEqual([]);
	// Signed in, the account's games still on their way.
	account.loading = false;
	account.signedIn = true;
	account.rows = undefined;
	view.rerender(<GameCatalog />);
	expect(listedPuzzles()).toEqual([]);
	expect(asked.puzzles).toEqual([]);
	account.rows = [];
	view.rerender(<GameCatalog />);
	expect(listedPuzzles()).toEqual([]);
});
it("ignores a stored puzzle without a session id", () => {
	const [own] = browserPuzzles("s1");
	stored.puzzles = [own];
	localStorage.setItem(
		"arcade-club.sudoku.sessions",
		JSON.stringify([
			null,
			3,
			{},
			{ sessionId: 7 },
			{ sessionId: "" },
			{ sessionId: "s1" },
		]),
	);
	render(<GameCatalog />);
	expect(listedPuzzles()).toEqual(["/sudoku/s1"]);
	expect(asked.puzzles.at(-1)).toEqual(["s1"]);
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

describe("removing an online game from Continue", () => {
	function showRoom(status: "lobby" | "active", participant: string) {
		account.signedIn = true;
		account.rows = [
			{ session: { ...room, status }, participant: { _id: participant } },
		];
		const view = render(<GameCatalog />);
		fireEvent.click(screen.getByText(/Hide this/));
		fireEvent.click(
			screen.getByRole("button", {
				name: "Remove Music Timeline, Friday night",
			}),
		);
		return view;
	}

	it("lets the host call off a game in its waiting room", async () => {
		cancelGame.mockResolvedValue(null);
		showRoom("lobby", "old");
		expect(screen.getByRole("alertdialog").textContent).toContain(
			"Cancel this game?",
		);
		fireEvent.click(screen.getByText("Cancel game"));
		await waitFor(() => expect(screen.queryByText("Friday night")).toBeNull());
		expect(cancelGame).toHaveBeenCalledWith({
			sessionId: "s1",
			hostParticipantId: "old",
			guestId: "guest",
		});
	});

	it("keeps the game and says why when calling it off fails", async () => {
		cancelGame.mockRejectedValue(new Error("offline"));
		showRoom("lobby", "old");
		fireEvent.click(screen.getByText("Cancel game"));
		expect((await screen.findByRole("alert")).textContent).toBe(
			messages.en.common.errors.somethingWentWrong,
		);
		expect(screen.getByText("Friday night")).toBeTruthy();
	});

	it("closes on Escape and hands focus back to the remove button", () => {
		showRoom("lobby", "old");
		fireEvent.click(screen.getByText("Keep it"));
		const opener = screen.getByRole("button", {
			name: "Remove Music Timeline, Friday night",
		});
		opener.focus();
		fireEvent.click(opener);
		fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
		expect(screen.queryByRole("alertdialog")).toBeNull();
		expect(document.activeElement).toBe(opener);
		expect(cancelGame).not.toHaveBeenCalled();
	});

	it("keeps Tab inside the dialog", () => {
		showRoom("lobby", "old");
		const dialog = screen.getByRole("alertdialog");
		const keep = screen.getByRole("button", { name: "Keep it" });
		keep.focus();
		fireEvent.keyDown(dialog, { key: "Tab" });
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Cancel game" }),
		);
		fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
		expect(document.activeElement).toBe(keep);
	});

	it.each([
		["a player in the waiting room", "lobby", "current"],
		["the host of a running game", "active", "old"],
	] as const)("only hides it for %s", (_, status, participant) => {
		const view = showRoom(status, participant);
		expect(screen.getByRole("alertdialog").textContent).toContain(
			"Remove from Continue?",
		);
		fireEvent.click(screen.getByText("Remove"));
		expect(screen.queryByText("Friday night")).toBeNull();
		expect(cancelGame).not.toHaveBeenCalled();
		view.unmount();
		render(<GameCatalog />);
		expect(screen.queryByText("Friday night")).toBeNull();
	});
});

describe("removing a game saved in this browser from Continue", () => {
	function remove(name: string, title: string) {
		fireEvent.click(screen.getByRole("button", { name }));
		expect(screen.getByRole("alertdialog").textContent).toContain(title);
		fireEvent.click(screen.getByText("Remove"));
	}

	it("takes a puzzle off the puzzle list", () => {
		stored.puzzles = browserPuzzles("s1");
		const view = render(<GameCatalog />);
		expect(listedPuzzles()).toEqual(["/sudoku/s1"]);
		remove("Remove Sudoku, Puzzle s1", "Remove this puzzle?");
		expect(listedPuzzles()).toEqual([]);
		expect(localStorage.getItem("arcade-club.sudoku.sessions")).toBe("[]");
		view.unmount();
		render(<GameCatalog />);
		expect(listedPuzzles()).toEqual([]);
	});

	it("hides an account puzzle in this browser", () => {
		const [puzzle] = browserPuzzles("a");
		localStorage.setItem("arcade-club.sudoku.sessions", "[]");
		account.signedIn = true;
		account.rows = [{ session: puzzle, participant: { _id: "p" } }];
		render(<GameCatalog />);
		expect(listedPuzzles()).toEqual(["/sudoku/a"]);
		remove("Remove Sudoku, Puzzle a", "Remove this puzzle?");
		expect(listedPuzzles()).toEqual([]);
		expect(localStorage.getItem("arcade-club.sudoku.hidden")).toBe('["a"]');
	});

	it.each(["local", "computer"] as const)(
		"deletes the %s backgammon save and keeps the other",
		(mode) => {
			const saves = {
				local: newLocalMatch(1),
				computer: newLocalMatch(2, undefined, {
					color: COMPUTER_COLOR,
					strength: "normal",
				}),
			};
			for (const [key, match] of Object.entries(saves))
				localStorage.setItem(
					`arcade-club.backgammon.${key}`,
					JSON.stringify({ ...match, history: [match.state] }),
				);
			render(<GameCatalog />);
			fireEvent.click(screen.getByText(/Hide this/));
			const names = {
				computer: "Remove Backgammon, Against the computer",
				local: "Remove Backgammon, Pass-and-play",
			};
			const other = mode === "local" ? "computer" : "local";
			expect(screen.getByText(messages.en.play.againstComputer)).toBeTruthy();
			expect(screen.getByText(messages.en.play.passAndPlay)).toBeTruthy();
			fireEvent.click(screen.getByRole("button", { name: names[mode] }));
			expect(screen.getByRole("alertdialog").textContent).toContain(
				"Delete this saved game?",
			);
			fireEvent.click(screen.getByText("Remove"));
			expect(screen.queryByRole("button", { name: names[mode] })).toBeNull();
			expect(screen.getByRole("button", { name: names[other] })).toBeTruthy();
			expect(
				localStorage.getItem(`arcade-club.backgammon.${mode}`),
			).toBeUndefined();
			expect(
				localStorage.getItem(`arcade-club.backgammon.${other}`),
			).toBeTruthy();
		},
	);
});
