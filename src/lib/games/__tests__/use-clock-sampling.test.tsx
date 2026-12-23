// @vitest-environment jsdom
import { HEARTBEAT_MS } from "@arcadeclub/core/presence";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const SKEW = 5_000;
const convex = vi.hoisted(() => ({
	online: true,
	clock: vi.fn(() => Promise.resolve(Date.now() + 5_000)),
}));
vi.mock("convex/react", () => ({
	useMutation: () => convex.clock,
	useConvexConnectionState: () => ({ isWebSocketConnected: convex.online }),
}));

import { useClockSampling } from "../use-clock-sampling";
import { serverClock } from "../use-presence-now";

const resetClock = () => {
	const now = Date.now();
	serverClock.sample(now, now, now);
};

beforeEach(() => {
	vi.useFakeTimers();
	convex.online = true;
	convex.clock.mockClear();
	resetClock();
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	resetClock();
});

it("sets the server clock from the reply, on opening, the interval and a shown tab", async () => {
	renderHook(() => useClockSampling(true));
	await act(async () => {});
	expect(convex.clock).toHaveBeenCalledTimes(1);
	expect(serverClock.now() - Date.now()).toBe(SKEW);
	await act(async () => vi.advanceTimersByTime(HEARTBEAT_MS));
	expect(convex.clock).toHaveBeenCalledTimes(2);
	await act(async () => document.dispatchEvent(new Event("visibilitychange")));
	expect(convex.clock).toHaveBeenCalledTimes(3);
});

it("asks nothing while off, as for a seated player whose heartbeats do it", async () => {
	renderHook(() => useClockSampling(false));
	await act(async () => vi.advanceTimersByTime(HEARTBEAT_MS));
	expect(convex.clock).not.toHaveBeenCalled();
});

it("asks nothing offline, where the answer would wait in a queue", async () => {
	convex.online = false;
	renderHook(() => useClockSampling(true));
	await act(async () => vi.advanceTimersByTime(HEARTBEAT_MS));
	expect(convex.clock).not.toHaveBeenCalled();
	expect(serverClock.now() - Date.now()).toBe(0);
});

it("asks the moment the connection is back, not at the next interval", async () => {
	convex.online = false;
	const { rerender } = renderHook(() => useClockSampling(true));
	expect(convex.clock).not.toHaveBeenCalled();
	convex.online = true;
	rerender();
	await act(async () => {});
	expect(convex.clock).toHaveBeenCalledTimes(1);
	expect(serverClock.now() - Date.now()).toBe(SKEW);
});
