/**
 * The Convex auth hook asks for a token again once the network is back after
 * an empty fetch: Convex itself gives up after two (APP-2282).
 */
import { act, renderHook } from "@testing-library/react-native";
import { TOKEN_RETRY_DELAYS_MS, useConvexAuthFromClerk } from "./provider";

let mockAuth: {
	isLoaded: boolean;
	isSignedIn: boolean;
	getToken: jest.Mock;
	sessionId: string | null;
	sessionClaims?: { aud?: string };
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
		await act(async () => {
			await expect(
				result.current.fetchAccessToken({ forceRefreshToken: true }),
			).resolves.toBe("jwt");
		});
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
		await act(async () => {
			await expect(first({ forceRefreshToken: false })).resolves.toBeNull();
		});

		await act(async () => source.set(true));
		expect(result.current.fetchAccessToken).not.toBe(first);
	});

	// The socket can be back before Clerk's request fails (APP-2282 review).
	it("tries again while connected when the token fails after the socket is back", async () => {
		jest.useFakeTimers();
		try {
			const source = fakeSource(false);
			let fail: (error: Error) => void = () => {};
			mockAuth.getToken.mockReturnValueOnce(
				new Promise((_, reject) => {
					fail = reject;
				}),
			);
			const { result } = await renderAuth(source);
			const first = result.current.fetchAccessToken;
			const pending = first({ forceRefreshToken: false });

			await act(async () => source.set(true));
			expect(result.current.fetchAccessToken).toBe(first);
			await act(async () => {
				fail(new Error("network_error"));
				await pending;
			});

			await act(async () => jest.advanceTimersByTime(TOKEN_RETRY_DELAYS_MS[0]));
			expect(result.current.fetchAccessToken).not.toBe(first);
		} finally {
			jest.useRealTimers();
		}
	});

	it("stops the waited tries after the last delay, until the socket reconnects", async () => {
		jest.useFakeTimers();
		try {
			const source = fakeSource(true);
			mockAuth.getToken.mockResolvedValue(null);
			const { result } = await renderAuth(source);
			const seen = new Set([result.current.fetchAccessToken]);
			await act(async () => {
				await result.current.fetchAccessToken({ forceRefreshToken: false });
			});
			for (const delay of TOKEN_RETRY_DELAYS_MS) {
				await act(async () => jest.advanceTimersByTime(delay));
				// Convex calls the new function, which comes back empty again.
				await act(async () => {
					await result.current.fetchAccessToken({ forceRefreshToken: false });
				});
				seen.add(result.current.fetchAccessToken);
			}
			expect(seen.size).toBe(TOKEN_RETRY_DELAYS_MS.length + 1);

			const last = result.current.fetchAccessToken;
			await act(async () => jest.advanceTimersByTime(10 * 60_000));
			expect(result.current.fetchAccessToken).toBe(last);

			await act(async () => source.set(false));
			await act(async () => source.set(true));
			expect(result.current.fetchAccessToken).not.toBe(last);
		} finally {
			jest.useRealTimers();
		}
	});

	it("asks Clerk's native Convex integration without the template", async () => {
		mockAuth.sessionClaims = { aud: "convex" };
		mockAuth.getToken.mockResolvedValue("jwt");
		const { result } = await renderAuth(fakeSource(true));
		await act(async () => {
			await result.current.fetchAccessToken({ forceRefreshToken: false });
		});
		expect(mockAuth.getToken).toHaveBeenCalledWith({ skipCache: false });
	});

	it("leaves a working token alone across reconnects", async () => {
		const source = fakeSource(true);
		mockAuth.getToken.mockResolvedValue("jwt");
		const { result } = await renderAuth(source);
		const first = result.current.fetchAccessToken;
		await act(async () => {
			await first({ forceRefreshToken: false });
		});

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
