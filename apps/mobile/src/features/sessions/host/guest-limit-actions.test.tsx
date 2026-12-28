import { messages } from "@arcadeclub/core/messages";
import { fireEvent, renderHook, screen } from "@testing-library/react-native";
import { useRouter } from "expo-router";
import { renderScreen } from "../../../../test/render-screen";
import { returnAfterSignIn } from "../../../auth/return-target";
import { useQuery } from "../../../convex/query-cache";
import { rememberSeat } from "../session-seats";
import { GuestLimitActions, useGuestRoomLimit } from "./guest-limit-actions";

const gate = messages.en.common.hostGate;
const push = jest.fn();
const replace = jest.fn();
jest.mock("expo-router", () => ({
	...jest.requireActual("expo-router"),
	useRouter: jest.fn(),
	usePathname: () => "/beat-the-clock/new",
}));
jest.mock("../../../auth/return-target", () => ({
	returnAfterSignIn: jest.fn(),
}));
jest.mock("../../../convex/query-cache", () => ({ useQuery: jest.fn() }));
jest.mock("../session-seats", () => ({ rememberSeat: jest.fn() }));
jest.mock("../../players/identity/use-player-identity", () => ({
	usePlayerIdentity: () => ({ guestId: "guest-1" }),
}));

const ROOM = {
	sessionId: "s1",
	participantId: "p1",
	gameType: "beat-the-clock",
} as const;
const refused = { data: { code: "guestRoomOpen" } };

beforeEach(() => {
	push.mockClear();
	replace.mockClear();
	jest.mocked(rememberSeat).mockClear();
	jest.mocked(useRouter).mockReturnValue({ push, replace } as never);
});

describe("GuestLimitActions (APP-2218)", () => {
	it("takes a guest refused a second room back to the first", async () => {
		await renderScreen(<GuestLimitActions room={ROOM as never} />);
		await fireEvent.press(screen.getByText(gate.backToRoom));
		expect(rememberSeat).toHaveBeenCalledWith(ROOM);
		expect(replace).toHaveBeenCalledWith({
			pathname: "/beat-the-clock/[sessionId]",
			params: { sessionId: "s1" },
		});
		await fireEvent.press(screen.getByTestId("guest-limit-sign-in"));
		expect(returnAfterSignIn).toHaveBeenCalledWith("/beat-the-clock/new");
		expect(push).toHaveBeenCalledWith("/sign-in");
	});

	it("offers sign-in alone until the room is known", async () => {
		await renderScreen(<GuestLimitActions room={null} />);
		expect(screen.queryByTestId("guest-limit-back")).toBeNull();
		expect(screen.getByTestId("guest-limit-sign-in")).toBeTruthy();
	});
});

describe("useGuestRoomLimit (APP-2218)", () => {
	it("blocks while the guest's room is open or loading, and goes stale once it closes", async () => {
		jest.mocked(useQuery).mockReturnValue(ROOM);
		const { result, rerender } = await renderHook(() =>
			useGuestRoomLimit(refused),
		);
		expect(result.current).toEqual({ blocked: true, stale: false, room: ROOM });
		expect(jest.mocked(useQuery).mock.lastCall?.[1]).toEqual({
			guestId: "guest-1",
		});
		jest.mocked(useQuery).mockReturnValue(undefined);
		await rerender({});
		expect(result.current).toEqual({ blocked: true, stale: false, room: null });
		jest.mocked(useQuery).mockReturnValue(null);
		await rerender({});
		expect(result.current).toEqual({ blocked: false, stale: true, room: null });
	});

	it("leaves every other error alone, and asks nothing", async () => {
		jest.mocked(useQuery).mockClear().mockReturnValue(undefined);
		for (const error of [
			{ data: { code: "guestHostingFull" } },
			new Error("offline"),
			null,
		]) {
			const { result } = await renderHook(() => useGuestRoomLimit(error));
			expect(result.current).toEqual({
				blocked: false,
				stale: false,
				room: null,
			});
		}
		expect(
			jest.mocked(useQuery).mock.calls.every(([, args]) => args === "skip"),
		).toBe(true);
	});
});
