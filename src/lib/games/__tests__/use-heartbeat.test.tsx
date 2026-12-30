// @vitest-environment jsdom
import { HEARTBEAT_MS, SEAT_SILENT_AFTER_MS } from "@arcadeclub/core/presence";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";

const convex = vi.hoisted(() => ({
	beat: vi.fn(() => Promise.resolve({ serverNow: Date.now() })),
}));
vi.mock("convex/react", () => ({
	useMutation: () => convex.beat,
	useConvexConnectionState: () => ({ isWebSocketConnected: true }),
	useConvexAuth: () => ({ isLoading: false }),
}));
vi.mock("#/lib/games/sessions", () => ({
	getOrCreateGuestIdentity: () => ({ id: "guest-1" }),
}));

import { useHeartbeat } from "../use-heartbeat";

const SEAT = "seat-1" as Id<"sessionParticipants">;
let visibility: DocumentVisibilityState = "visible";

const show = (state: DocumentVisibilityState) =>
	act(async () => {
		visibility = state;
		document.dispatchEvent(new Event("visibilitychange"));
	});

beforeEach(() => {
	vi.useFakeTimers();
	convex.beat.mockClear();
	visibility = "visible";
	vi.spyOn(document, "visibilityState", "get").mockImplementation(
		() => visibility,
	);
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

it("beats at once and on the interval while the tab is shown", async () => {
	renderHook(() => useHeartbeat(SEAT));
	expect(convex.beat).toHaveBeenCalledTimes(1);
	expect(convex.beat).toHaveBeenCalledWith({
		participantId: SEAT,
		guestId: "guest-1",
	});
	await act(async () => vi.advanceTimersByTime(HEARTBEAT_MS * 2));
	expect(convex.beat).toHaveBeenCalledTimes(3);
});

it("sends one last beat on hiding, none while hidden, and one on coming back", async () => {
	renderHook(() => useHeartbeat(SEAT));
	expect(convex.beat).toHaveBeenCalledTimes(1);
	await show("hidden");
	expect(convex.beat).toHaveBeenCalledTimes(2);
	await act(async () => vi.advanceTimersByTime(SEAT_SILENT_AFTER_MS * 2));
	expect(convex.beat).toHaveBeenCalledTimes(2);
	await show("visible");
	expect(convex.beat).toHaveBeenCalledTimes(3);
	await act(async () => vi.advanceTimersByTime(HEARTBEAT_MS));
	expect(convex.beat).toHaveBeenCalledTimes(4);
});

it("leaves no gap longer than the silence window around a short flicker", async () => {
	const sent: number[] = [];
	convex.beat.mockImplementation(() => {
		sent.push(Date.now());
		return Promise.resolve({ serverNow: Date.now() });
	});
	renderHook(() => useHeartbeat(SEAT));
	await act(async () => vi.advanceTimersByTime(HEARTBEAT_MS - 1));
	await show("hidden");
	await act(async () => vi.advanceTimersByTime(SEAT_SILENT_AFTER_MS - 1));
	await show("visible");
	const gaps = sent.slice(1).map((at, index) => at - (sent[index] ?? at));
	expect(Math.max(...gaps)).toBeLessThanOrEqual(SEAT_SILENT_AFTER_MS);
});

it("sends nothing without a seat, and stops on unmount", async () => {
	const { rerender, unmount } = renderHook(
		({ seat }: { seat: Id<"sessionParticipants"> | undefined }) =>
			useHeartbeat(seat),
		{
			initialProps: { seat: undefined } as {
				seat: Id<"sessionParticipants"> | undefined;
			},
		},
	);
	await show("visible");
	expect(convex.beat).not.toHaveBeenCalled();
	rerender({ seat: SEAT });
	expect(convex.beat).toHaveBeenCalledTimes(1);
	unmount();
	await show("hidden");
	await act(async () => vi.advanceTimersByTime(HEARTBEAT_MS));
	expect(convex.beat).toHaveBeenCalledTimes(1);
});
