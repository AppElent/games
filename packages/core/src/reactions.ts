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
 * A clock that never jumps: `performance.now()` keeps counting steadily when
 * the device corrects its wall clock, so a learned gap stays true.
 */
function steadyNow() {
	// Core builds without the DOM types; every runtime here has `performance`.
	const { performance } = globalThis as { performance?: { now(): number } };
	return performance?.now() ?? Date.now();
}

/**
 * How long each newly seen reaction stays on screen, by its age on the
 * server's clock. The device's clock may run ahead or behind, so this learns
 * the gap from the reactions themselves: the smallest "arrived minus sent"
 * seen so far is the offset plus the quickest delivery, and a reaction's age
 * is how far its own gap exceeds that. Arrivals are timed on a steady clock
 * (`now`), so a wall-clock correction mid-room never shifts the gap. The first
 * reaction ever seen counts as live; afterwards one a reconnect brings back
 * late shows only for what is left of its `REACTION_SHOW_MS`, and a live one
 * gets the full time however wrong the device's clock is. Give a batch newest
 * first, so its live rows set the gap before older ones are judged.
 */
export function createReactionClock(now: () => number = steadyNow) {
	let quickest = Number.POSITIVE_INFINITY;
	return {
		/** Feeds rows the screen will not show (the first answer) into the gap. */
		learn(sentAt: number) {
			quickest = Math.min(quickest, now() - sentAt);
		},
		/** Milliseconds this reaction should stay; zero or less means skip it. */
		showMs(sentAt: number) {
			const gap = now() - sentAt;
			quickest = Math.min(quickest, gap);
			return REACTION_SHOW_MS - (gap - quickest);
		},
	};
}
