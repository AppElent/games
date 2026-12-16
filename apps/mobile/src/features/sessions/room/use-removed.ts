/**
 * Whether the host removed this phone's player from the room. Their row stays
 * in the bundle, marked; the phone then drops the seat, so the game leaves
 * Continue.
 */
import { useEffect } from "react";
import { forgetSeat } from "../session-seats";

export function useRemoved(
	sessionId: string,
	participants:
		| readonly { _id: string; kickedAt?: number }[]
		| null
		| undefined,
	participantId: string | null | undefined,
) {
	const removed = Boolean(
		participants?.some((row) => row._id === participantId && row.kickedAt),
	);
	useEffect(() => {
		if (removed) forgetSeat(sessionId);
	}, [removed, sessionId]);
	return removed;
}
