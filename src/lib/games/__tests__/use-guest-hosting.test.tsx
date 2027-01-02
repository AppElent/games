// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGuestHosting } from "#/lib/games/use-guest-hosting";

const cap = vi.hoisted(() => ({
	value: undefined as { fullUntil: number | null } | undefined,
}));
vi.mock("convex/react", () => ({
	useQuery: (_ref: unknown, args: unknown) =>
		args === "skip" ? undefined : cap.value,
}));

describe("useGuestHosting", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(1_000_000);
	});
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		cap.value = undefined;
	});

	it("is unavailable for a game guests cannot host, or when signed in", () => {
		cap.value = { fullUntil: null };
		expect(
			renderHook(() => useGuestHosting("connect-four", false)).result.current,
		).toBe("unavailable");
		expect(
			renderHook(() => useGuestHosting("hitster", true)).result.current,
		).toBe("unavailable");
	});

	it("opens on time when a full cap arrives after the first draw", () => {
		const { result, rerender } = renderHook(() =>
			useGuestHosting("beat-the-clock", false),
		);
		expect(result.current).toBe("loading");
		// The cap answer comes a minute later, full for another five minutes.
		act(() => vi.advanceTimersByTime(60_000));
		cap.value = { fullUntil: Date.now() + 300_000 };
		rerender();
		expect(result.current).toBe("full");
		act(() => vi.advanceTimersByTime(299_000));
		expect(result.current).toBe("full");
		act(() => vi.advanceTimersByTime(1_001));
		expect(result.current).toBe("open");
	});
});
