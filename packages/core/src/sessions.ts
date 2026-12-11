import { fmt } from "./i18n/format";

export const SESSION_STATUSES = [
	"lobby",
	"active",
	"completed",
	"cancelled",
] as const;

export const COMPLETED_REASONS = [
	"finished",
	"cancelled",
	"abandoned",
] as const;

export const PARTICIPANT_ROLES = ["host", "player", "watcher"] as const;

/** The longest session title the server stores. */
export const MAX_TITLE_LENGTH = 80;

/** The longest player name the server stores. */
export const MAX_PLAYER_NAME_LENGTH = 32;

/**
 * One character as a reader sees it: a flag's two letters, or a code point
 * with what joins onto it. In the order of the pattern: the rest of a family
 * emoji, a consonant that a virama stacks or joins (Hindi, Bengali, Burmese,
 * Khmer), vowel signs and accents, the Thai and Lao vowel am, the vowels and
 * finals of decomposed Korean, half-width Japanese voicing marks, skin tones,
 * and the tags of a subdivision flag.
 * A joiner never takes a flag's letter: that would split the flag after it.
 * Spelled out because Hermes has no `Intl.Segmenter`. The repeat is bounded
 * so that endless stacked accents still split somewhere.
 */
const VISIBLE_CHARACTER =
	/[\u{1f1e6}-\u{1f1ff}]{2}|.(?:\u200d[^\u{1f1e6}-\u{1f1ff}]?|[\u094d\u09cd\u0acd\u0b4d\u0c4d\u0d4d\u1039\u17d2\u1a60\u1b44\u1bab\ua9c0\uaaf6]\p{L}|[\p{M}\u200c]|[\u0e33\u0eb3\u1160-\u11ff\uff9e\uff9f]|[\u{1f3fb}-\u{1f3ff}]|[\u{e0020}-\u{e007f}]){0,9}/gsu;

/**
 * Trimmed, and cut to at most `maxLength` UTF-16 units without splitting a
 * character. Half an emoji is not valid text, and Convex refuses to store it;
 * a letter without its vowel sign reads as another syllable.
 */
export function trimToLength(value: string, maxLength: number) {
	const text = value.trim();
	if (text.length <= maxLength) {
		return text;
	}
	let kept = "";
	for (const [character] of text.matchAll(VISIBLE_CHARACTER)) {
		if (kept.length + character.length > maxLength) {
			break;
		}
		kept += character;
	}
	return kept.trimEnd();
}

export type LocalGuestIdentity = {
	id: string;
	displayName: string;
	createdAt: number;
};

export function normalizeJoinCode(value: string) {
	return value.replace(/[^a-z0-9]/gi, "").toUpperCase();
}

export function formatJoinCode(value: string) {
	const normalized = normalizeJoinCode(value);
	if (normalized.length <= 4) {
		return normalized;
	}
	return `${normalized.slice(0, 3)} ${normalized.slice(3)}`;
}

/** Room codes the server makes: no 0/O or 1/I, which read alike. */
export const JOIN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const JOIN_CODE_LENGTH = 6;

const JOIN_CODE_MAX_LENGTH = 8;

/** The longest code `isJoinCodeLike` accepts, as `formatJoinCode` prints it. */
export const FORMATTED_JOIN_CODE_MAX_LENGTH = JOIN_CODE_MAX_LENGTH + 1;

export function isJoinCodeLike(value: string) {
	const normalized = normalizeJoinCode(value);
	return normalized.length >= 4 && normalized.length <= JOIN_CODE_MAX_LENGTH;
}

/** A guest's name from their id, in the given `common.session.guestName` template. */
export function getGuestDisplayName(guestId: string, template: string) {
	const digits = guestId.replace(/\D/g, "").slice(-3).padStart(3, "0");
	return fmt(template, { number: digits });
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const GUEST_ID = new RegExp(`^guest_${UUID}$`, "i");
const SEAT_SECRET = new RegExp(`^(?:${UUID}){2}$`, "i");

/**
 * Whether a guest id is a whole random UUID. Participant ids are public, so
 * the guest id is what proves a guest's seats to the server; older installs
 * made a short one that could be guessed.
 */
export function isUnguessableGuestId(id: string) {
	return GUEST_ID.test(id);
}

export function createGuestIdentity(
	nameTemplate: string,
	randomUUID: () => string,
	now = Date.now(),
): LocalGuestIdentity {
	const id = `guest_${randomUUID()}`;
	return {
		id,
		displayName: getGuestDisplayName(id, nameTemplate),
		createdAt: now,
	};
}

/**
 * The stored guest, or a new one when there is none or its id can be
 * guessed. A replaced guest keeps its name but not its seats in running games.
 */
export function resolveGuestIdentity(
	stored: LocalGuestIdentity | null,
	nameTemplate: string,
	randomUUID: () => string,
): LocalGuestIdentity {
	if (stored && isUnguessableGuestId(stored.id)) {
		return stored;
	}
	const created = createGuestIdentity(nameTemplate, randomUUID);
	return stored ? { ...created, displayName: stored.displayName } : created;
}

export type Invite = { token: string } | { code: string };

/** The `/join` link for an invite. Pass `""` as origin for a same-site link. */
export function buildInviteUrl(origin: string, invite: Invite) {
	const base = origin.replace(/\/+$/, "");
	const query =
		"token" in invite
			? `token=${encodeURIComponent(invite.token)}`
			: `code=${encodeURIComponent(invite.code)}`;
	return `${base}/join?${query}`;
}

function queryParam(query: string, name: string) {
	for (const pair of query.split("&")) {
		const [key, value = ""] = pair.split("=");
		if (key !== name) continue;
		try {
			return decodeURIComponent(value.replace(/\+/g, " "));
		} catch {
			return null;
		}
	}
	return null;
}

/**
 * The invite in a scanned QR code or pasted text: a `/join?token=` or
 * `/join?code=` link (web origin or any app scheme), or a bare room code.
 * `null` for anything else.
 */
export function parseInvite(text: string): Invite | null {
	const value = text.trim();
	if (value.includes("://")) {
		const [before, after = ""] = value.split("?", 2);
		if (!/(^|\/)join\/?$/i.test(before)) return null;
		const query = after.split("#", 1)[0];
		const token = queryParam(query, "token");
		if (token) return { token };
		const code = queryParam(query, "code");
		return code && isJoinCodeLike(code)
			? { code: normalizeJoinCode(code) }
			: null;
	}
	return /^[a-z0-9 -]+$/i.test(value) && isJoinCodeLike(value)
		? { code: normalizeJoinCode(value) }
		: null;
}

/**
 * The secret a device keeps for a card-table seat after joining. A returning
 * seat keeps the one it holds; a seat the join just claimed, or one this
 * device never held, takes the new one, so an account's seat can move here.
 */
export function seatSecretAfterJoin<
	Held extends { participantId: string; seatSecret?: string },
>(
	held: Held | null | undefined,
	joined: { participantId: string; seatClaimed: boolean },
	newSecret: string,
): Held["seatSecret"] | string {
	return held?.participantId === joined.participantId && !joined.seatClaimed
		? held.seatSecret
		: newSecret;
}

/**
 * A new secret for a table seat (cards, dice): two random UUIDs. The table
 * checks it on every move, so it must be unguessable: participant ids are
 * public. Every web and phone build has made this shape since tables shipped.
 */
export function createSeatSecret(randomUUID: () => string) {
	return `${randomUUID()}${randomUUID()}`;
}

/**
 * Whether a seat secret has the shape `createSeatSecret` makes. Either case
 * passes, since a UUID's hex digits may come upper case from a native API.
 */
export function isSeatSecret(secret: string) {
	return SEAT_SECRET.test(secret);
}
