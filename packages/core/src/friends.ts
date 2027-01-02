/**
 * Friends (APP-1233 part 2): a 6-character code is the only way to connect.
 * The rules the server enforces and the clients show share these numbers.
 * designs/profile/APP-1233-data-model.md.
 */
import { isSilent } from "./presence";
import { type Invite, JOIN_CODE_ALPHABET } from "./sessions";

/** The same alphabet as room codes: no 0/O or 1/I, which read alike. */
export const FRIEND_CODE_ALPHABET = JOIN_CODE_ALPHABET;
export const FRIEND_CODE_LENGTH = 6;

/** Codes an account may enter per hour. */
export const FRIEND_CODE_TRIES_PER_HOUR = 10;
/** Invites a host may send per hour. */
export const INVITES_PER_HOUR = 10;
/** The people you last finished a game with. */
export const RECENT_PLAYERS_LIMIT = 20;

/** Upper case, without spaces, dashes or anything outside the alphabet. */
export function normalizeFriendCode(value: string) {
	return codeChars(value).slice(0, FRIEND_CODE_LENGTH);
}

function codeChars(value: string) {
	return value
		.toUpperCase()
		.split("")
		.filter((char) => FRIEND_CODE_ALPHABET.includes(char))
		.join("");
}

/**
 * A code field's new value after an edit: the code in a pasted friend link,
 * else the edit normalized, or the code as it was when the edit would make
 * it longer than a code. A field can't use a length limit for this, since a
 * pasted code may carry spaces.
 */
export function editFriendCode(previous: string, typed: string) {
	if (refusesFriendCodeEdit(typed)) return previous;
	return friendCodeFromLink(typed) ?? normalizeFriendCode(typed);
}

/**
 * Whether a code field keeps its code rather than take this edit: longer
 * than a code, and not a friend link either.
 */
export function refusesFriendCodeEdit(typed: string) {
	return (
		codeChars(typed).length > FRIEND_CODE_LENGTH &&
		friendCodeFromLink(typed) === null
	);
}

/** Whether a typed value is a whole code. */
export function isFriendCode(value: string) {
	return normalizeFriendCode(value).length === FRIEND_CODE_LENGTH;
}

/** `K7QM2X` as `K7Q M2X`, easier to read aloud. */
export function formatFriendCode(code: string) {
	const normalized = normalizeFriendCode(code);
	return normalized.length <= 3
		? normalized
		: `${normalized.slice(0, 3)} ${normalized.slice(3)}`;
}

/**
 * The web path a friend link opens; both apps read the same keys. `from`,
 * the sharer's player id, lets the page show who sent the link: the server
 * names a player only for a code and id that belong together, so a short
 * code alone never reveals anyone (`friends.previewLink`).
 */
export function friendLinkPath(code: string, from?: string | null) {
	const path = `/friend?code=${normalizeFriendCode(code)}`;
	return from && isFriendLinkFrom(from) ? `${path}&from=${from}` : path;
}

/** A Convex document id's shape: what `from` in a friend link may hold. */
export const FRIEND_LINK_FROM = /^[0-9a-z]{16,64}$/;

/** Whether a link's `from` can be a player id; anything else is ignored. */
export function isFriendLinkFrom(value: string) {
	return FRIEND_LINK_FROM.test(value);
}

/** The game a friend row's "Your turn" opens on the web. */
export function turnPath(turn: { gameType: TurnGameType; sessionId: string }) {
	switch (turn.gameType) {
		case "card-games":
			return `/cards/table/${turn.sessionId}`;
		case "dice-games":
			return `/dice/table/${turn.sessionId}`;
		default:
			return `/${turn.gameType}/${turn.sessionId}`;
	}
}

/** The games whose friend rows can say "Your turn": those that take turns. */
export const TURN_GAME_TYPES = [
	"card-games",
	"dice-games",
	"backgammon",
	"chess",
	"connect-four",
] as const;
export type TurnGameType = (typeof TURN_GAME_TYPES)[number];

/**
 * The turn games the phone app offers too (`features.ts`). A friend row
 * names one of these over a web-only game, so both apps can open it.
 */
export const PHONE_TURN_GAME_TYPES: ReadonlySet<TurnGameType> = new Set([
	"card-games",
	"dice-games",
	"backgammon",
]);

/** A friend link: any web origin's `/friend`, or one of the app's schemes. */
const FRIEND_LINK =
	/^(https?:\/\/[^/?#]+\/|arcadeclub(-preview|-dev)?:\/\/)friend\/?$/i;

/**
 * The code in a friend link (`friendLinkPath` on any origin, or the app's
 * scheme form), as a scanned QR or pasted text carries it; null for anything
 * else, a room's invite link or a code of the wrong length included.
 */
export function friendCodeFromLink(text: string): string | null {
	const raw = linkValue(text, "code");
	return raw === null ? null : friendLinkCode(raw);
}

/**
 * The sharer's player id in a friend link whose code reads
 * (`friendCodeFromLink`); null when it has none or one of the wrong shape.
 */
export function friendLinkFromOf(text: string): string | null {
	if (friendCodeFromLink(text) === null) return null;
	const from = linkValue(text, "from");
	return from !== null && isFriendLinkFrom(from) ? from : null;
}

/**
 * A friend link that names its sharer, as its code and `from`: pasted or
 * scanned, it opens the confirm that shows who sent it, never a straight
 * send. Null for anything else, a code-only link included.
 */
export function namedFriendLinkOf(
	text: string,
): { code: string; from: string } | null {
	const code = friendCodeFromLink(text);
	const from = friendLinkFromOf(text);
	return code !== null && from !== null ? { code, from } : null;
}

/**
 * A link's code as it must be written: exactly a code, any case, nothing
 * else in it. Unlike a typed code (`normalizeFriendCode`), a link's value
 * with more in it is refused, never cut down to a code. Null otherwise.
 */
export function friendLinkCode(raw: string): string | null {
	// Checked before upper-casing, which can turn one character into two.
	if (!/^[A-Za-z0-9]+$/.test(raw)) return null;
	const code = raw.toUpperCase();
	return code.length === FRIEND_CODE_LENGTH &&
		code.split("").every((char) => FRIEND_CODE_ALPHABET.includes(char))
		? code
		: null;
}

/** The decoded value of `key` in a friend link's query, or null. */
function linkValue(text: string, key: string): string | null {
	const trimmed = text.trim().split("#", 1)[0];
	const mark = trimmed.indexOf("?");
	if (mark < 0 || !FRIEND_LINK.test(trimmed.slice(0, mark))) return null;
	// Keys are read decoded, as the routes read them (`fr%6Fm` is `from`); the
	// first pair with the key wins, and every character after its `=` counts.
	for (const part of trimmed.slice(mark + 1).split("&")) {
		const at = part.indexOf("=");
		if (at < 0 || decodePart(part.slice(0, at)) !== key) continue;
		return decodePart(part.slice(at + 1));
	}
	return null;
}

function decodePart(raw: string): string | null {
	try {
		return decodeURIComponent(raw);
	} catch {
		return null;
	}
}

/** A new random code from `random` (n values in [0, 1)). */
export function makeFriendCode(random: () => number) {
	let code = "";
	for (let index = 0; index < FRIEND_CODE_LENGTH; index += 1) {
		code +=
			FRIEND_CODE_ALPHABET[Math.floor(random() * FRIEND_CODE_ALPHABET.length)];
	}
	return code;
}

/**
 * A friend's room as the list shows it: only while their screen is still
 * there, since a closed tab leaves the seat behind (`isSilent`).
 */
export function liveFriendRoom<R extends { lastSeen: number }>(
	room: R | null,
	now: number,
): R | null {
	return room && !isSilent(room.lastSeen, now) ? room : null;
}

/** How to join a friend's open room: its code, or a two-seat game's share link. */
export function friendRoomInvite(
	room: { joinCode: string | null; shareToken?: string | null } | null,
): Invite | null {
	if (room?.joinCode) return { code: room.joinCode };
	if (room?.shareToken) return { token: room.shareToken };
	return null;
}

/**
 * Friends' times for a daily with your own among them, fastest first; you
 * come before a friend with the same time.
 */
export function friendsTodayBoard<F extends { seconds: number }>(
	friends: readonly F[],
	seconds: number,
): ({ you: true; seconds: number } | ({ you: false } & F))[] {
	const rows: ({ you: true; seconds: number } | ({ you: false } & F))[] =
		friends.map((friend) => ({ ...friend, you: false as const }));
	const at = rows.findIndex((row) => row.seconds >= seconds);
	rows.splice(at === -1 ? rows.length : at, 0, { you: true, seconds });
	return rows;
}
