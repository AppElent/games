import { HEARTBEAT_MS } from "@arcadeclub/core/presence";
import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import type { Id } from "../../../convex/api";
import { useHeartbeat } from "./use-heartbeat";
import { serverClock } from "./use-presence-now";

const SKEW = 2 * 60_000;
const mockBeat = jest.fn(() =>
	Promise.resolve({ serverNow: Date.now() + SKEW }),
);
let mockLoading = false;
let mockOnline = true;
jest.mock("convex/react", () => ({
	useMutation: () => mockBeat,
	useConvexConnectionState: () => ({ isWebSocketConnected: mockOnline }),
	useConvexAuth: () => ({ isLoading: mockLoading }),
}));
jest.mock("../../players/identity/use-player-identity", () => ({
	readGuestIdentity: () => ({ id: "guest-1" }),
}));

const SEAT = "seat-1" as Id<"sessionParticipants">;
let toState: (state: AppStateStatus) => void;
const remove = jest.fn();

beforeEach(() => {
	jest.useFakeTimers();
	jest.clearAllMocks();
	mockLoading = false;
	mockOnline = true;
	jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
		toState = listener as typeof toState;
		return { remove } as ReturnType<typeof AppState.addEventListener>;
	});
});
afterEach(() => {
	jest.useRealTimers();
	jest.restoreAllMocks();
});

it("skips a beat whose timer fires while the app is in the background", async () => {
	const { unmount } = await renderHook(() => useHeartbeat(SEAT));
	expect(mockBeat).toHaveBeenCalledTimes(1);
	const appState = AppState as { currentState: unknown };
	const before = appState.currentState;
	appState.currentState = "background";
	try {
		await act(async () => jest.advanceTimersByTime(HEARTBEAT_MS * 2));
		expect(mockBeat).toHaveBeenCalledTimes(1);
	} finally {
		appState.currentState = before;
	}
	await act(async () => toState("active"));
	expect(mockBeat).toHaveBeenCalledTimes(2);
	await unmount();
});

it("beats at once, on the interval, and when the app is back in front", async () => {
	const { unmount } = await renderHook(() => useHeartbeat(SEAT));
	expect(mockBeat).toHaveBeenCalledTimes(1);
	expect(mockBeat).toHaveBeenCalledWith({
		participantId: SEAT,
		guestId: "guest-1",
	});
	await act(async () => jest.advanceTimersByTime(HEARTBEAT_MS));
	expect(mockBeat).toHaveBeenCalledTimes(2);
	await act(async () => toState("background"));
	expect(mockBeat).toHaveBeenCalledTimes(2);
	await act(async () => toState("active"));
	expect(mockBeat).toHaveBeenCalledTimes(3);
	await unmount();
	expect(remove).toHaveBeenCalled();
	jest.advanceTimersByTime(HEARTBEAT_MS);
	expect(mockBeat).toHaveBeenCalledTimes(3);
});

it("waits for sign-in to settle, and for a seat", async () => {
	mockLoading = true;
	const { rerender } = await renderHook(
		({ seat }: { seat: typeof SEAT | null }) => useHeartbeat(seat),
		{ initialProps: { seat: SEAT as typeof SEAT | null } },
	);
	expect(mockBeat).not.toHaveBeenCalled();
	mockLoading = false;
	await rerender({ seat: null });
	expect(mockBeat).not.toHaveBeenCalled();
	await rerender({ seat: SEAT });
	expect(mockBeat).toHaveBeenCalledTimes(1);
});

it("sets the server clock from the reply, whatever this phone's clock says", async () => {
	await renderHook(() => useHeartbeat(SEAT));
	await act(async () => {});
	expect(serverClock.now() - Date.now()).toBe(SKEW);
});

it("sends nothing offline, where a beat would land late, and beats again on reconnecting", async () => {
	mockOnline = false;
	const { rerender } = await renderHook(() => useHeartbeat(SEAT));
	await act(async () => jest.advanceTimersByTime(HEARTBEAT_MS * 2));
	expect(mockBeat).not.toHaveBeenCalled();
	mockOnline = true;
	await rerender({});
	expect(mockBeat).toHaveBeenCalledTimes(1);
});
