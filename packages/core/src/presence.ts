/**
 * Who is still there in an online room or at a table: every open screen sends
 * a heartbeat (`sessions.heartbeat`), and a seat that has sent none for a while
 * counts as away.
 */
import { GAME_SESSION_POLICY, type GameType } from "./games";

/**
 * The games whose screens send that heartbeat, on web and the phone: every
 * game played with others online. A solo game's seat is never anyone's room.
 * A new shared game's screens must send it too (`useRoomPresence` or `useDuel`
 * on web, `useHeartbeat` on the phone), or friends see a stale room.
 */
export const GAMES_WITH_HEARTBEAT: ReadonlySet<GameType> = new Set(
	(
		Object.entries(GAME_SESSION_POLICY) as [
			keyof typeof GAME_SESSION_POLICY,
			{ joinMode: string },
		][]
	)
		.filter(([, policy]) => policy.joinMode !== "solo")
		.map(([game]) => game),
);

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

/**
 * A round trip slower than this says more about the network than the clock:
 * the guess can be off by half the round trip (more, for a request that
 * waited in a queue), and a reaction lasts only 2 s.
 */
export const CLOCK_SAMPLE_MAX_ROUND_TRIP_MS = 1_000;

/** A new guess this close to the last is noise, and redraws nothing. */
export const CLOCK_OFFSET_STEP_MS = 250;

/**
 * The server's time as this device best knows it. `lastSeen` is stamped by the
 * server, so judging silence against this device's own clock would show
 * everyone as away on a clock that runs fast, and no one on one that runs slow.
 * Each heartbeat reply carries the server's time; until the first arrives, the
 * device's own clock stands in, and so it does for a viewer who holds no seat
 * and so sends no heartbeat.
 */
export function createServerClock(localNow = () => Date.now()) {
	let offset = 0;
	const listeners = new Set<() => void>();
	return {
		/** The server's time now. */
		now: () => localNow() + offset,
		/**
		 * Learns from one reply: the server's `serverNow` fell between `sentAt`
		 * and `receivedAt` on this device, most likely halfway.
		 */
		sample(sentAt: number, serverNow: number, receivedAt: number) {
			const roundTrip = receivedAt - sentAt;
			if (roundTrip < 0 || roundTrip > CLOCK_SAMPLE_MAX_ROUND_TRIP_MS) return;
			const next = serverNow - (sentAt + roundTrip / 2);
			if (Math.abs(next - offset) < CLOCK_OFFSET_STEP_MS) return;
			offset = next;
			for (const listener of listeners) listener();
		},
		/** Calls `listener` whenever the guess changes. Returns the unsubscribe. */
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
}

export type ServerClock = ReturnType<typeof createServerClock>;
