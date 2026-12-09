// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type CoachModule = typeof import("../coach");

/** What Convex tells the coach: who is signed in and which games they finished. */
const convex = vi.hoisted(() => ({
	auth: { isLoading: false, isAuthenticated: false },
	finished: undefined as string[] | undefined,
}));

vi.mock("convex/react", () => ({
	useConvexAuth: () => convex.auth,
	useQuery: (_query: unknown, args: unknown) =>
		args === "skip" ? undefined : convex.finished,
}));

/** A fresh coach module per test: what it keeps in memory starts empty. */
async function freshCoach(): Promise<CoachModule> {
	vi.resetModules();
	return import("../coach");
}

function mapStore(setItem?: (key: string, value: string) => void) {
	const store = new Map<string, string>();
	return {
		getItem: vi.fn((key: string) => store.get(key) ?? null),
		setItem: vi.fn(
			setItem ?? ((key: string, value: string) => void store.set(key, value)),
		),
		removeItem: vi.fn((key: string) => void store.delete(key)),
	};
}

function quotaExceeded(): never {
	throw new DOMException("full", "QuotaExceededError");
}

type Seen = { renders: number; tip: string | null };

/** A Pesten coach that counts its renders in `seen`. */
function Probe({
	coach,
	gameKey,
	seen,
}: {
	coach: CoachModule;
	gameKey: string;
	seen: Seen;
}) {
	seen.renders += 1;
	seen.tip = coach.useCoach("pesten", gameKey, ["playCard"]).tip;
	return null;
}

/** A Pesten coach that writes down every tip it renders with. */
function Watch({ coach, tips }: { coach: CoachModule; tips: unknown[] }) {
	tips.push(coach.useCoach("pesten", "g1", ["playCard"]).tip);
	return null;
}

function renderCoach(coach: CoachModule, gameKey = "g1") {
	const seen: Seen = { renders: 0, tip: null };
	const view = render(<Probe coach={coach} gameKey={gameKey} seen={seen} />);
	return {
		seen,
		next: (key: string) =>
			view.rerender(<Probe coach={coach} gameKey={key} seen={seen} />),
	};
}

describe("first-game coach when saving fails", () => {
	beforeEach(() => {
		// Node's own localStorage shadows jsdom's and is off without a file.
		vi.stubGlobal("localStorage", mapStore());
	});
	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
	});

	it("saves once and renders a few times when storage works", async () => {
		const store = mapStore();
		vi.stubGlobal("localStorage", store);
		const { seen } = renderCoach(await freshCoach());
		expect(seen.tip).toBe("playCard");
		expect(seen.renders).toBeLessThanOrEqual(3);
		expect(store.setItem).toHaveBeenCalledTimes(1);
	});

	it("keeps its progress in memory when setItem throws, with one attempt per trigger", async () => {
		const store = mapStore(quotaExceeded);
		vi.stubGlobal("localStorage", store);
		const coach = await freshCoach();
		const { seen, next } = renderCoach(coach);
		expect(seen.tip).toBe("playCard");
		expect(seen.renders).toBeLessThanOrEqual(3);
		expect(store.setItem).toHaveBeenCalledTimes(1);

		// A second game: the first game's tip stays shown in memory, not again.
		next("g2");
		expect(seen.tip).toBeNull();
		expect(seen.renders).toBeLessThanOrEqual(6);
		expect(store.setItem.mock.calls.length).toBeLessThanOrEqual(2);

		// Show tips again still works without a store: the reset's write, then
		// at most one from the coach showing the tip again.
		const before = store.setItem.mock.calls.length;
		act(() => coach.resetCoachTips("pesten"));
		expect(seen.tip).toBe("playCard");
		expect(seen.renders).toBeLessThanOrEqual(10);
		expect(store.setItem.mock.calls.length - before).toBeLessThanOrEqual(2);
	});

	it("does not loop when localStorage is missing", async () => {
		vi.stubGlobal("localStorage", undefined);
		const { seen } = renderCoach(await freshCoach());
		expect(seen.tip).toBe("playCard");
		expect(seen.renders).toBeLessThanOrEqual(3);
	});

	it("does not loop when localStorage is blocked", async () => {
		Object.defineProperty(globalThis, "localStorage", {
			configurable: true,
			get() {
				throw new DOMException("blocked", "SecurityError");
			},
		});
		const { seen } = renderCoach(await freshCoach());
		expect(seen.tip).toBe("playCard");
		expect(seen.renders).toBeLessThanOrEqual(3);
	});

	it("a second coach on the page does not set off the first", async () => {
		const store = mapStore(quotaExceeded);
		vi.stubGlobal("localStorage", store);
		const coach = await freshCoach();
		const first = renderCoach(coach);
		const second = renderCoach(coach, "g1");
		expect(first.seen.renders).toBeLessThanOrEqual(5);
		expect(second.seen.renders).toBeLessThanOrEqual(5);
		expect(store.setItem.mock.calls.length).toBeLessThanOrEqual(2);
	});
});

describe("first-game coach and the account's finished games", () => {
	beforeEach(() => {
		vi.stubGlobal("localStorage", mapStore());
	});
	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
		convex.auth = { isLoading: false, isAuthenticated: false };
		convex.finished = undefined;
	});

	it("shows tips to a guest", async () => {
		const { seen } = renderCoach(await freshCoach());
		expect(seen.tip).toBe("playCard");
	});

	it("shows tips to a signed-in player who has not finished a Pesten game", async () => {
		convex.auth = { isLoading: false, isAuthenticated: true };
		convex.finished = ["yatzy"];
		const { seen } = renderCoach(await freshCoach());
		expect(seen.tip).toBe("playCard");
	});

	it("never shows a tip to a player who has finished a Pesten game, not even while loading", async () => {
		const store = mapStore();
		vi.stubGlobal("localStorage", store);
		const coach = await freshCoach();
		const tips: unknown[] = [];
		convex.auth = { isLoading: true, isAuthenticated: false };
		const view = render(<Watch coach={coach} tips={tips} />);
		convex.auth = { isLoading: false, isAuthenticated: true };
		view.rerender(<Watch coach={coach} tips={tips} />);
		convex.finished = ["pesten"];
		view.rerender(<Watch coach={coach} tips={tips} />);
		view.rerender(<Watch coach={coach} tips={tips} />);
		expect(tips.every((tip) => tip === null)).toBe(true);
		// Nothing is stored: the coach is left as it was.
		expect(store.setItem).not.toHaveBeenCalled();
	});
});
