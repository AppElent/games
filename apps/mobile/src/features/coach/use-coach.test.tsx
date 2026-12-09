import { act, render } from "@testing-library/react-native";
import Storage from "expo-sqlite/kv-store";
import { remove, STORAGE_KEYS } from "../../storage/local-store";
import { resetCoachTips, useCoach } from "./use-coach";

type Seen = { renders: number; tip: string | null };

/** A Pesten coach that counts its renders in `seen`. */
function Probe({ gameKey, seen }: { gameKey: string; seen: Seen }) {
	seen.renders += 1;
	seen.tip = useCoach("pesten", gameKey, ["playCard"]).tip;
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
