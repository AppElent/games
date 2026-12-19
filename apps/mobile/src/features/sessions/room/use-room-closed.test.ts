import { renderHook } from "@testing-library/react-native";
import type { Id } from "../../../convex/api";
import { findSeat, forgetSeat, rememberSeat } from "../session-seats";
import { roomClosedReason, useRoomClosed } from "./use-room-closed";

const ME = "seat-me";
const players = [{ _id: ME }, { _id: "seat-other", kickedAt: 1 }];

describe("roomClosedReason", () => {
	it("keeps an open room open", () => {
		expect(
			roomClosedReason({ status: "lobby", participants: players }, ME),
		).toBeNull();
		expect(roomClosedReason(undefined, ME)).toBeNull();
	});

	it("closes a room the host cancelled, seated or not", () => {
		expect(
			roomClosedReason({ status: "cancelled", participants: players }, ME),
		).toBe("cancelled");
		expect(roomClosedReason({ status: "cancelled" }, null)).toBe("cancelled");
	});

	it("closes it to a removed player, whatever its status", () => {
		const removed = [{ _id: ME, kickedAt: 1 }];
		expect(
			roomClosedReason({ status: "lobby", participants: removed }, ME),
		).toBe("removed");
		expect(
			roomClosedReason({ status: "cancelled", participants: removed }, ME),
		).toBe("removed");
	});

	it("leaves another player's removal to them", () => {
		expect(
			roomClosedReason({ status: "active", participants: players }, ME),
		).toBeNull();
	});
});

describe("useRoomClosed", () => {
	const sessionId = "session-closed";
	beforeEach(() => {
		rememberSeat({
			sessionId: sessionId as Id<"gameSessions">,
			participantId: ME as Id<"sessionParticipants">,
			gameType: "card-games",
		});
	});
	afterEach(() => forgetSeat(sessionId));

	it("drops the seat once the host cancels, so the game leaves Continue", async () => {
		const { result } = await renderHook(() =>
			useRoomClosed(sessionId, { status: "cancelled" }, ME),
		);
		expect(result.current).toBe("cancelled");
		expect(findSeat(sessionId)).toBeUndefined();
	});

	it.each(["lobby", "active"] as const)(
		"keeps the seat while the room is %s",
		async (status) => {
			const { result } = await renderHook(() =>
				useRoomClosed(sessionId, { status }, ME),
			);
			expect(result.current).toBeNull();
			expect(findSeat(sessionId)?.participantId).toBe(ME);
		},
	);
});
