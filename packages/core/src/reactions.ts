/**
 * Party-room reactions and the TV screen's limits (APP-1234). A player taps one
 * of five fixed emoji; every phone and TV in the room shows it with their name.
 */

/** The fixed tray, in the order the phones show it. */
export const REACTION_EMOJI = ["👏", "😂", "😮", "🔥", "🎉"] as const;

export type ReactionEmoji = (typeof REACTION_EMOJI)[number];

/** One reaction per player per this long; the server ignores a faster tap. */
export const REACTION_COOLDOWN_MS = 2000;

/** How long a bubble stays: it rises for `REACTION_RISE_MS`, then fades. */
export const REACTION_SHOW_MS = 2000;
export const REACTION_RISE_MS = 1200;

/** The most bubbles on one screen at once; the room query returns this many. */
export const REACTION_MAX_ON_SCREEN = 6;

/** Reactions older than this are deleted by the hourly clean-up. */
export const REACTION_KEEP_MS = 60 * 60 * 1000;

/** The longest name the TV screen prints. */
export const TV_NAME_MAX_LENGTH = 20;

/** A name as the TV prints it: at most `TV_NAME_MAX_LENGTH` characters, by code point. */
export function tvName(name: string) {
	const chars = Array.from(name.trim());
	return chars.length <= TV_NAME_MAX_LENGTH
		? chars.join("")
		: chars.slice(0, TV_NAME_MAX_LENGTH).join("");
}

/** Why a reaction was not sent: too soon after the last, or the sender can see the secret. */
export type ReactionResult = "sent" | "cooldown" | "secret";

/** Whether this sender's last reaction still blocks a new one. */
export function reactionCoolingDown(
	lastSentAt: number | undefined,
	now: number,
) {
	return lastSentAt !== undefined && now - lastSentAt < REACTION_COOLDOWN_MS;
}

/** The address the TV opens, as the Show on TV sheet prints it. */
export const TV_ADDRESS = "arcade-club.appelent.nl/tv";

/**
 * How long a newly seen reaction stays on screen. One that arrives while the
 * room is live is new by definition and gets the full `REACTION_SHOW_MS`,
 * whatever the device's clock says. One a reconnect brings back (`backlog`)
 * gets what is left of its time, judged by the device's best guess at the
 * server's time; zero or less means it is too old to show.
 */
export function reactionShowMs(
	sentAt: number,
	{ backlog, serverNow }: { backlog: boolean; serverNow: number },
) {
	if (!backlog) return REACTION_SHOW_MS;
	return Math.min(REACTION_SHOW_MS, REACTION_SHOW_MS - (serverNow - sentAt));
}
