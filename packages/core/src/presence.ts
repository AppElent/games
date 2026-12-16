/**
 * Who is still there in an online room or at a table: every open screen sends
 * a heartbeat (`sessions.heartbeat`), and a seat that has sent none for a while
 * counts as away.
 */

/** How often an open screen says its player is still there. */
export const HEARTBEAT_MS = 20_000;

/** How long a seat can go without a heartbeat before it counts as away. */
export const SEAT_SILENT_AFTER_MS = 60_000;

/** How often a screen looks again: going quiet sends no update of its own. */
export const PRESENCE_TICK_MS = 15_000;

export function isSilent(lastSeen: number, now: number) {
	return now - lastSeen > SEAT_SILENT_AFTER_MS;
}

/** The players others see as away. Never the viewer, a watcher or a removed player. */
export function awayPlayers<
	P extends { _id: string; role: string; lastSeen: number; kickedAt?: number },
>(
	participants: readonly P[],
	viewerId: string | null | undefined,
	now: number,
) {
	return participants.filter(
		(participant) =>
			participant._id !== viewerId &&
			participant.role !== "watcher" &&
			!participant.kickedAt &&
			isSilent(participant.lastSeen, now),
	);
}
