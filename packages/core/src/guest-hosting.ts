/**
 * Limits on rooms a guest hosts without an account (APP-1285): one open room
 * per guest, a cap on new guest rooms per hour across everyone, and an idle
 * room closes after a while. An account host is never limited.
 */

/** New guest rooms allowed per `GUEST_ROOM_CAP_WINDOW_MS`, across all guests. */
export const GUEST_ROOMS_PER_HOUR = 200;

/** The window the cap counts over. */
export const GUEST_ROOM_CAP_WINDOW_MS = 60 * 60_000;

/** How long a guest room may go without any sign of play before it closes. */
export const GUEST_ROOM_IDLE_MS = 6 * 60 * 60_000;

/**
 * Whether a guest may host this game right now: `unavailable` for a game
 * guests never host, `loading` before `guestRooms.hosting` answers, `full`
 * until the time it named, else `open`.
 */
export type GuestHosting = "unavailable" | "loading" | "open" | "full";

export function guestHostingState(
	gameAllowsGuests: boolean,
	hosting: { fullUntil: number | null } | undefined,
	now: number,
): GuestHosting {
	if (!gameAllowsGuests) return "unavailable";
	if (hosting === undefined) return "loading";
	return (hosting.fullUntil ?? 0) > now ? "full" : "open";
}

/**
 * Errors a guest gets from a guest limit (APP-2218): trying again cannot
 * succeed, so a host screen offers the way out instead (back to the open room,
 * or sign in).
 */
export type GuestLimitError = "guestRoomOpen" | "guestHostingFull";

export function isGuestLimitError(
	code: string | null | undefined,
): code is GuestLimitError {
	return code === "guestRoomOpen" || code === "guestHostingFull";
}
