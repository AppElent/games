/**
 * The words the web "My games" page and the phone Profile tab share: the
 * avatar's label, who a recent game was with, and how it ended.
 */
import type { AvatarMotif, PlayerHue } from "./avatars";
import { formatElapsed } from "./elapsed";
import type { profile } from "./i18n/en/profile";
import { fmt, joinNames, plural } from "./i18n/format";

type MeMessages = (typeof profile)["me"];

/** "Pink · Fox". */
export function avatarLabel(
	me: MeMessages,
	hue: PlayerHue,
	motif: AvatarMotif,
): string {
	return fmt(me.avatarLabel, { hue: me.hues[hue], motif: me.motifs[motif] });
}

/** The most names a recent game lists before "and 3 more". */
const NAMED_PLAYERS = 3;

/**
 * "With Noor, Daan and 3 more". `players` are the named other players,
 * `otherPlayers` everyone else who played, named or not.
 */
export function recentPlayersLine(
	me: MeMessages,
	locale: string,
	players: readonly { name: string }[],
	otherPlayers: number,
): string {
	if (otherPlayers === 0) return me.alone;
	const names = players.slice(0, NAMED_PLAYERS).map((player) => player.name);
	if (names.length === 0) return plural(locale, otherPlayers, me.withOthers);
	const more = otherPlayers - names.length;
	if (more > 0) {
		return fmt(me.withMore, { names: names.join(", "), count: more });
	}
	return fmt(me.withPlayers, { names: joinNames(names, me.and) });
}

/** "Won", "Lost", "Solved 9:48" or "Finished". */
export function recentResult(
	me: MeMessages,
	result: "won" | "lost" | "solved" | "finished",
	seconds: number | null,
): string {
	if (result === "solved" && seconds !== null) {
		return fmt(me.result.solved, { time: formatElapsed(seconds) });
	}
	return result === "solved" ? me.result.finished : me.result[result];
}
