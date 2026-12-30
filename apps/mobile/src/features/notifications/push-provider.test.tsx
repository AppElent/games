import { act, renderHook } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import type { ReactNode } from "react";
import { Alert } from "react-native";
import { LocaleProvider } from "../../i18n";
import { readText, STORAGE_KEYS, writeText } from "../../storage/local-store";
import {
	PushProvider,
	playsWithOthers,
	RELEASE_WAIT_MS,
	useAskForPushOnStart,
	usePush,
} from "./push-provider";
import {
	pendingPushRelease,
	registeredPush,
	rememberRegisteredPush,
} from "./push-registration";

jest.unmock("./push-provider");

const mockMutations: Record<string, jest.Mock> = {
	"push:registerDevice": jest.fn(() =>
		Promise.resolve({ releaseKey: "rel_key1" }),
	),
	"push:releaseDevice": jest.fn(() => Promise.resolve(null)),
};
const mockSignOut = jest.fn(() => Promise.resolve());
let mockUserId: string | null = "user_phone";

jest.mock("convex/react", () => ({
	useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
	useMutation: (ref: never) =>
		mockMutations[jest.requireActual("convex/server").getFunctionName(ref)],
}));
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({
		isLoaded: true,
		isSignedIn: mockUserId !== null,
		userId: mockUserId,
		sessionId: mockUserId === null ? null : "sess_phone",
		signOut: mockSignOut,
	}),
}));
jest.mock("expo-router", () => ({ usePathname: () => "/" }));

const permissions = jest.mocked(Notifications.getPermissionsAsync);
const request = jest.mocked(Notifications.requestPermissionsAsync);

function wrapper({ children }: { children: ReactNode }) {
	return (
		<LocaleProvider>
			<PushProvider>{children}</PushProvider>
		</LocaleProvider>
	);
}

/** Answers the explain alert with its button `index` (0 Not now, 1 Turn on). */
function answerAlert(index: number) {
	return jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => {
		buttons?.[index]?.onPress?.();
	});
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.useRealTimers();
	mockUserId = "user_phone";
	writeText(STORAGE_KEYS.pushExplained, "");
	writeText(STORAGE_KEYS.pushRegistration, "");
	writeText(STORAGE_KEYS.pushRelease, "");
	permissions.mockResolvedValue({ granted: false, canAskAgain: true } as never);
});

describe("PushProvider", () => {
	it("asks nothing at launch", async () => {
		const alert = answerAlert(1);
		await renderHook(() => usePush(), { wrapper });
		await act(async () => {});
		expect(alert).not.toHaveBeenCalled();
		expect(request).not.toHaveBeenCalled();
	});

	it("asks once a game starts, explaining first, and only once per install", async () => {
		const alert = answerAlert(0);
		const { rerender } = await renderHook(
			({ started }: { started: boolean }) => useAskForPushOnStart(started),
			{ wrapper, initialProps: { started: false } },
		);
		await act(async () => {});
		expect(alert).not.toHaveBeenCalled();
		await rerender({ started: true });
		await act(async () => {});
		expect(alert).toHaveBeenCalledTimes(1);
		// "Not now": iOS's sheet never shows, and no later game asks again.
		expect(request).not.toHaveBeenCalled();
		expect(readText(STORAGE_KEYS.pushExplained)).toBe("1");
	});

	it("shows iOS's sheet on Turn on, then registers the token in the app's language", async () => {
		answerAlert(1);
		request.mockImplementation(async () => {
			permissions.mockResolvedValue({ granted: true } as never);
			return { granted: true } as never;
		});
		await renderHook(() => useAskForPushOnStart(true), { wrapper });
		await act(async () => {});
		expect(request).toHaveBeenCalledTimes(1);
		expect(mockMutations["push:registerDevice"]).toHaveBeenCalledWith({
			token: "ExponentPushToken[test]",
			platform: "ios",
			locale: "en",
			expectedUserId: "user_phone",
			sessionId: "sess_phone",
		});
		expect(registeredPush()).toEqual({
			token: "ExponentPushToken[test]",
			releaseKey: "rel_key1",
			userId: "user_phone",
		});
	});

	it("takes the token back before signing out", async () => {
		permissions.mockResolvedValue({ granted: true } as never);
		const { result } = await renderHook(() => usePush(), { wrapper });
		await act(async () => {});
		expect(registeredPush()).not.toBeNull();
		await act(() => result.current.signOut());
		expect(mockMutations["push:releaseDevice"]).toHaveBeenCalledWith({
			token: "ExponentPushToken[test]",
			releaseKey: "rel_key1",
		});
		expect(mockSignOut).toHaveBeenCalled();
		expect(
			mockMutations["push:releaseDevice"].mock.invocationCallOrder[0],
		).toBeLessThan(mockSignOut.mock.invocationCallOrder[0]);
		expect(registeredPush()).toBeNull();
		expect(pendingPushRelease()).toBeNull();
	});

	it("keeps a release that could not be sent, for the next launch", async () => {
		permissions.mockResolvedValue({ granted: true } as never);
		const { result } = await renderHook(() => usePush(), { wrapper });
		await act(async () => {});
		mockMutations["push:releaseDevice"].mockRejectedValueOnce(
			new Error("offline"),
		);
		await act(() => result.current.signOut());
		expect(mockSignOut).toHaveBeenCalled();
		expect(pendingPushRelease()).toEqual({
			token: "ExponentPushToken[test]",
			releaseKey: "rel_key1",
		});
	});

	it("signs out offline after a few seconds, keeping the release for later", async () => {
		permissions.mockResolvedValue({ granted: true } as never);
		const { result } = await renderHook(() => usePush(), { wrapper });
		await act(async () => {});
		jest.useFakeTimers();
		// Offline: Convex holds the call and never answers.
		mockMutations["push:releaseDevice"].mockReturnValueOnce(
			new Promise(() => {}),
		);
		let done = false;
		await act(async () => {
			void result.current.signOut().then(() => {
				done = true;
			});
		});
		expect(mockSignOut).not.toHaveBeenCalled();
		await act(async () => {
			jest.advanceTimersByTime(RELEASE_WAIT_MS);
		});
		expect(mockSignOut).toHaveBeenCalled();
		expect(done).toBe(true);
		expect(pendingPushRelease()).toEqual({
			token: "ExponentPushToken[test]",
			releaseKey: "rel_key1",
		});
	});

	it("releases a registration the last account left behind", async () => {
		// Signed out some other way: the phone still holds the old registration.
		rememberRegisteredPush({
			token: "ExponentPushToken[old]",
			releaseKey: "rel_old",
			userId: "user_before",
		});
		mockUserId = null;
		await renderHook(() => usePush(), { wrapper });
		await act(async () => {});
		expect(mockMutations["push:releaseDevice"]).toHaveBeenCalledWith({
			token: "ExponentPushToken[old]",
			releaseKey: "rel_old",
		});
		expect(registeredPush()).toBeNull();
	});

	it("takes back a registration that lands after the account left", async () => {
		permissions.mockResolvedValue({ granted: true } as never);
		let land: (value: { releaseKey: string }) => void = () => {};
		mockMutations["push:registerDevice"].mockReturnValueOnce(
			new Promise((resolve) => {
				land = resolve;
			}),
		);
		const { result } = await renderHook(() => usePush(), { wrapper });
		await act(async () => {});
		await act(() => result.current.signOut());
		await act(async () => land({ releaseKey: "rel_late" }));
		expect(mockMutations["push:releaseDevice"]).toHaveBeenCalledWith({
			token: "ExponentPushToken[test]",
			releaseKey: "rel_late",
		});
		expect(registeredPush()).toBeNull();
	});
});

describe("playsWithOthers", () => {
	const room = [
		{ _id: "me", role: "player" },
		{ _id: "watcher", role: "watcher" },
		{ _id: "gone", role: "player", kickedAt: 1 },
	];

	it("asks a player only alongside another player, never a watcher", () => {
		expect(playsWithOthers(room, "me")).toBe(false);
		expect(
			playsWithOthers([...room, { _id: "friend", role: "player" }], "me"),
		).toBe(true);
		expect(
			playsWithOthers([...room, { _id: "friend", role: "player" }], "watcher"),
		).toBe(false);
	});
});
