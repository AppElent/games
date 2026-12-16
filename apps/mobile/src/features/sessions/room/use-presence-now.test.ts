import { PRESENCE_TICK_MS } from "@arcadeclub/core/presence";
import { act, renderHook } from "@testing-library/react-native";
import { useConvexConnectionState } from "convex/react";
import { usePresenceNow } from "./use-presence-now";

const START = 1_000_000;

function connect(isWebSocketConnected: boolean) {
	jest
		.mocked(useConvexConnectionState)
		.mockReturnValue({ isWebSocketConnected } as never);
}

beforeEach(() => {
	jest.useFakeTimers({ now: START });
	connect(true);
});

afterEach(() => {
	jest.useRealTimers();
	connect(true);
});

const tick = () => act(async () => jest.advanceTimersByTime(PRESENCE_TICK_MS));

describe("usePresenceNow", () => {
	it("follows the clock while online", async () => {
		const { result } = await renderHook(() => usePresenceNow());
		await tick();
		expect(result.current).toBe(START + PRESENCE_TICK_MS);
	});

	it("stands still while offline", async () => {
		connect(false);
		const { result } = await renderHook(() => usePresenceNow());
		await tick();
		expect(result.current).toBe(START);
	});

	it("skips the first tick after the phone slept", async () => {
		const { result } = await renderHook(() => usePresenceNow());
		jest.setSystemTime(START + 10 * PRESENCE_TICK_MS);
		await tick();
		expect(result.current).toBe(START);
		await tick();
		expect(result.current).toBe(START + 12 * PRESENCE_TICK_MS);
	});
});
