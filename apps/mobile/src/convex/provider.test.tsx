/**
 * The Convex auth hook asks for a token again once the socket is back after
 * an empty fetch: Convex itself gives up after two (APP-2282).
 */
import { act, renderHook } from "@testing-library/react-native";
import { useConvexAuthFromClerk } from "./provider";

let mockAuth: {
	isLoaded: boolean;
	isSignedIn: boolean;
	getToken: jest.Mock;
	sessionId: string | null;
};

jest.mock("@clerk/expo", () => ({ useAuth: () => mockAuth }));
jest.mock("../env", () => ({ env: { convexUrl: "https://x.convex.cloud" } }));
jest.mock("convex/react", () => ({
	ConvexProviderWithAuth: () => null,
	ConvexReactClient: jest.fn(() => ({})),
}));
jest.mock("@arcadeclub/core/convex-failures", () => ({
	reportConvexCallFailures: jest.fn(),
}));

function fakeSource(connected: boolean) {
	const listeners = new Set<(s: { isWebSocketConnected: boolean }) => void>();
	return {
		connectionState: () => ({ isWebSocketConnected: connected }) as never,
		subscribeToConnectionState: (
			listener: (s: { isWebSocketConnected: boolean }) => void,
		) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		set(next: boolean) {
			connected = next;
			for (const listener of listeners)
				listener({ isWebSocketConnected: next });
		},
		listeners,
	};
}

beforeEach(() => {
	mockAuth = {
		isLoaded: true,
		isSignedIn: true,
		getToken: jest.fn(),
		sessionId: "sess_1",
	};
});

async function renderAuth(source: ReturnType<typeof fakeSource>) {
	return renderHook(() => useConvexAuthFromClerk(source as never));
}

describe("useConvexAuthFromClerk", () => {
	it("hands Convex Clerk's convex token", async () => {
		mockAuth.getToken.mockResolvedValue("jwt");
		const { result } = await renderAuth(fakeSource(true));
		expect(result.current).toMatchObject({
			isLoading: false,
			isAuthenticated: true,
		});
		await expect(
			result.current.fetchAccessToken({ forceRefreshToken: true }),
		).resolves.toBe("jwt");
		expect(mockAuth.getToken).toHaveBeenCalledWith({
			template: "convex",
			skipCache: true,
		});
	});

	it("tries again once the socket is back after an offline fetch", async () => {
		const source = fakeSource(false);
		mockAuth.getToken.mockRejectedValue(new Error("network_error"));
		const { result } = await renderAuth(source);
		const first = result.current.fetchAccessToken;
		await expect(first({ forceRefreshToken: false })).resolves.toBeNull();

		await act(async () => source.set(true));
		expect(result.current.fetchAccessToken).not.toBe(first);
	});

	it("leaves a working token alone across reconnects", async () => {
		const source = fakeSource(true);
		mockAuth.getToken.mockResolvedValue("jwt");
		const { result } = await renderAuth(source);
		const first = result.current.fetchAccessToken;
		await first({ forceRefreshToken: false });

		await act(async () => source.set(false));
		await act(async () => source.set(true));
		expect(result.current.fetchAccessToken).toBe(first);
	});

	it("does not watch the socket for a guest", async () => {
		mockAuth.isSignedIn = false;
		const source = fakeSource(true);
		await renderAuth(source);
		expect(source.listeners.size).toBe(0);
	});
});
