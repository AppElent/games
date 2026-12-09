import { act, render } from "@testing-library/react-native";
import Storage from "expo-sqlite/kv-store";
import { useQuery } from "../../convex/query-cache";
import { remove, STORAGE_KEYS } from "../../storage/local-store";
import { useBackendAuthReady } from "../sessions/use-backend-auth-ready";
import { resetCoachTips, useCoach } from "./use-coach";

jest.mock("../sessions/use-backend-auth-ready", () => ({
	useBackendAuthReady: jest.fn(() => ({
		isSignedIn: false,
		ready: false,
		loading: false,
	})),
}));

/** Signs the player in; `loading` while Convex still exchanges the token. */
function signIn(loading = false) {
	jest.mocked(useBackendAuthReady).mockReturnValue({
		isSignedIn: true,
		ready: !loading,
		loading,
	});
}

/** The coached games the signed-in account has finished; undefined while loading. */
function finishedGames(games: string[] | undefined) {
	jest
		.mocked(useQuery)
		.mockImplementation((...call: unknown[]) =>
			call[1] === "skip" ? undefined : games,
		);
}

type Seen = { renders: number; tip: string | null };

/** A Pesten coach that counts its renders in `seen`. */
function Probe({ gameKey, seen }: { gameKey: string; seen: Seen }) {
	seen.renders += 1;
	seen.tip = useCoach("pesten", gameKey, ["playCard"]).tip;
	return null;
}

/** A Pesten coach that writes down every tip it renders with. */
function Watch({ tips }: { tips: unknown[] }) {
	tips.push(useCoach("pesten", "g1", ["playCard"]).tip);
	return null;
}

async function renderCoach(gameKey = "g1") {
	const seen: Seen = { renders: 0, tip: null };
	const view = await render(<Probe gameKey={gameKey} seen={seen} />);
	return {
		seen,
		next: (key: string) => view.rerender(<Probe gameKey={key} seen={seen} />),
	};
}

describe("first-game coach on the phone when saving fails", () => {
	beforeEach(() => remove(STORAGE_KEYS.coach));
	afterEach(async () => {
		jest.restoreAllMocks();
		// A working store takes what the coach kept in memory, then forgets it.
		await act(async () => resetCoachTips("pesten"));
		remove(STORAGE_KEYS.coach);
	});

	it("saves once and renders a few times when the store works", async () => {
		const setItem = jest.spyOn(Storage, "setItemSync");
		const { seen } = await renderCoach();
		expect(seen.tip).toBe("playCard");
		expect(seen.renders).toBeLessThanOrEqual(3);
		expect(setItem).toHaveBeenCalledTimes(1);
	});

	it("keeps its progress in memory when the store throws, with one attempt per trigger", async () => {
		const setItem = jest
			.spyOn(Storage, "setItemSync")
			.mockImplementation(() => {
				throw new Error("database or disk is full");
			});
		const { seen, next } = await renderCoach();
		expect(seen.tip).toBe("playCard");
		expect(seen.renders).toBeLessThanOrEqual(3);
		expect(setItem).toHaveBeenCalledTimes(1);

		// A second game: the first game's tip stays shown in memory, not again.
		await next("g2");
		expect(seen.tip).toBeNull();
		expect(seen.renders).toBeLessThanOrEqual(6);
		expect(setItem.mock.calls.length).toBeLessThanOrEqual(2);

		// Show tips again still works without a store: the reset's write, then
		// at most one from the coach showing the tip again.
		const before = setItem.mock.calls.length;
		await act(async () => resetCoachTips("pesten"));
		expect(seen.tip).toBe("playCard");
		expect(seen.renders).toBeLessThanOrEqual(10);
		expect(setItem.mock.calls.length - before).toBeLessThanOrEqual(2);
	});

	it("a second coach on the screen does not set off the first", async () => {
		const setItem = jest
			.spyOn(Storage, "setItemSync")
			.mockImplementation(() => {
				throw new Error("database or disk is full");
			});
		const first = await renderCoach();
		const second = await renderCoach();
		expect(first.seen.renders).toBeLessThanOrEqual(5);
		expect(second.seen.renders).toBeLessThanOrEqual(5);
		expect(setItem.mock.calls.length).toBeLessThanOrEqual(2);
	});
});

describe("first-game coach on the phone and the account's finished games", () => {
	beforeEach(() => remove(STORAGE_KEYS.coach));
	afterEach(async () => {
		jest.mocked(useBackendAuthReady).mockReturnValue({
			isSignedIn: false,
			ready: false,
			loading: false,
		});
		jest.mocked(useQuery).mockReset();
		await act(async () => resetCoachTips("pesten"));
		remove(STORAGE_KEYS.coach);
	});

	it("shows tips to a guest", async () => {
		const { seen } = await renderCoach();
		expect(seen.tip).toBe("playCard");
	});

	it("shows tips to a signed-in player who has not finished a Pesten game", async () => {
		signIn();
		finishedGames(["yatzy", "backgammon"]);
		const { seen } = await renderCoach();
		expect(seen.tip).toBe("playCard");
	});

	it("never shows a tip to a player who has finished a Pesten game, not even while loading", async () => {
		const setItem = jest.spyOn(Storage, "setItemSync");
		const tips: unknown[] = [];
		signIn(true);
		finishedGames(undefined);
		const view = await render(<Watch tips={tips} />);
		signIn();
		await view.rerender(<Watch tips={tips} />);
		finishedGames(["pesten"]);
		await view.rerender(<Watch tips={tips} />);
		await view.rerender(<Watch tips={tips} />);
		expect(tips.every((tip) => tip === null)).toBe(true);
		// Nothing is stored: the coach is left as it was.
		expect(setItem).not.toHaveBeenCalled();
		setItem.mockRestore();
	});

	it("shows tips again to a player who has finished a Pesten game once they ask", async () => {
		signIn();
		finishedGames(["pesten"]);
		const { seen } = await renderCoach();
		expect(seen.tip).toBeNull();
		await act(async () => resetCoachTips("pesten"));
		expect(seen.tip).toBe("playCard");
	});
});
