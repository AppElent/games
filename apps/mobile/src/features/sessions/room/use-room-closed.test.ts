import { roomClosedReason } from "./use-room-closed";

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
