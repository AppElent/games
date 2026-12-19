/**
 * Whether the room is closed to this phone's player, and why: the host removed
 * them (their row stays in the bundle, marked), or called the game off while it
 * waited. The phone then drops the seat, so the game leaves Continue.
 */
import type { SESSION_STATUSES } from "@arcadeclub/core/sessions";
import { useEffect } from "react";
import { forgetSeat } from "../session-seats";

export type RoomClosedReason = "removed" | "cancelled";

type Room = {
	status: (typeof SESSION_STATUSES)[number];
	participants?: readonly { _id: string; kickedAt?: number }[];
};

export function roomClosedReason(
	room: Room | null | undefined,
	participantId: string | null | undefined,
): RoomClosedReason | null {
	if (!room) return null;
	const removed = room.participants?.some(
		(row) => row._id === participantId && row.kickedAt,
	);
	if (participantId && removed) return "removed";
	if (room.status === "cancelled") return "cancelled";
	return null;
}

export function useRoomClosed(
	sessionId: string,
	room: Room | null | undefined,
	participantId: string | null | undefined,
) {
	const reason = roomClosedReason(room, participantId);
	useEffect(() => {
		if (reason) forgetSeat(sessionId);
	}, [reason, sessionId]);
	return reason;
}
