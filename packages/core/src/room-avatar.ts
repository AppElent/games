/**
 * The design's avatar fallback for party rooms and the TV (APP-1234): a
 * player's initial on a stable hue from their name, as designs/app-1230-sources
 * kit.js `hueFor` draws it. Once R3 avatars (APP-1233) ship, rooms draw the
 * player's picked avatar through them instead and this file goes.
 */

export const ROOM_HUES = [
	"cyan",
	"green",
	"pink",
	"orange",
	"amber",
	"violet",
] as const;
export type RoomHue = (typeof ROOM_HUES)[number];

/** The bright art hue of each disc: the same in both themes, like the game art. */
export const ROOM_HUE_FILL: Record<RoomHue, string> = {
	cyan: "#22d3ee",
	green: "#34d399",
	pink: "#f472b6",
	orange: "#fb923c",
	amber: "#fbbf24",
	violet: "#a78bfa",
};

/** The ink the initial is drawn in, on every hue. */
export const ROOM_AVATAR_INK = "#0f172a";

/** A stable hue from a name (kit.js `hueFor`). */
export function roomHue(name: string): RoomHue {
	let hash = 0;
	for (const char of name) {
		hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	}
	return ROOM_HUES[hash % ROOM_HUES.length];
}

/** The letter on a player's disc. */
export function roomInitial(name: string): string {
	const first = [...name.trim()][0];
	return first ? first.toLocaleUpperCase() : "?";
}
