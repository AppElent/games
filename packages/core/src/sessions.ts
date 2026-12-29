import { fmt } from "./i18n/format";
import { signalSeatTeam } from "./signal-words";

export const SESSION_STATUSES = [
	"lobby",
	"active",
	"completed",
	"cancelled",
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const COMPLETED_REASONS = [
	"finished",
	"cancelled",
	"abandoned",
] as const;

/** Why a waiting room shows its closed screen instead of the game. */
export type RoomClosedReason = "removed" | "cancelled";

export const PARTICIPANT_ROLES = ["host", "player", "watcher"] as const;

/** The longest session title the server stores. */
export const MAX_TITLE_LENGTH = 80;

/**
 * The most participant rows (players and spectators together) a room admits.
 * Far above any real party, so only made-up guest ids in a loop reach it
 * (APP-2292). A seat already in the room always gets back in.
 */
export const MAX_ROOM_PARTICIPANTS = 50;

/** The longest player name the server stores. */
export const MAX_PLAYER_NAME_LENGTH = 32;

/**
 * What joins onto the code point before it: accents and vowel signs, joiners,
 * the Thai and Lao vowel am, half-width Japanese voicing marks, skin tones and
 * the tags of a subdivision flag.
 */
const EXTEND = String.raw`[\p{M}\u200c\u200d\u0e33\u0eb3\uff9e\uff9f\u{1f3fb}-\u{1f3ff}\u{e0020}-\u{e007f}]`;

/**
 * The consonants that a virama joins into one letter, in the scripts of India,
 * Sri Lanka, Burma, Cambodia and Indonesia.
 */
const CONSONANT = String.raw`[\u0915-\u0939\u0958-\u095f\u0978-\u097f\u0995-\u09b9\u09dc-\u09df\u09f0\u09f1\u0a95-\u0ab9\u0af9\u0b15-\u0b39\u0b5c-\u0b5f\u0b71\u0c15-\u0c39\u0c58-\u0c5a\u0d15-\u0d3a\u0d9a-\u0dc6\u1000-\u102a\u103f\u1050-\u1055\u105a-\u105d\u1061\u1065\u1066\u106e-\u1070\u1075-\u1081\u108e\u1780-\u17b3\u1a20-\u1a54\u1b0b\u1b0c\u1b13-\u1b33\u1b45-\u1b4c\u1b83-\u1ba0\u1bae\u1baf\u1bbb-\u1bbd\ua989-\ua98b\ua98f-\ua9b2\ua9e0-\ua9ef\ua9fa-\ua9fe\uaa60-\uaa7f\uaae0-\uaaea\uabc0-\uabda]`;

/** The sign between two such consonants. Sinhala joins only with a joiner. */
const VIRAMA = String.raw`(?:[\u094d\u09cd\u0acd\u0b4d\u0c4d\u0d4d\u1039\u17d2\u1a60\u1b44\u1bab\ua9c0\uaaf6]\u200d?|\u0dca\u200d)`;

/** A Korean syllable in parts: leading consonants, then vowels, then finals. */
const KOREAN = String.raw`(?:[\u1100-\u115f\ua960-\ua97c]{0,4}[\uac00-\ud7a3]|[\u1100-\u115f\ua960-\ua97c]{1,4}|[\u1160-\u11ff\ud7b0-\ud7fb])[\u1160-\u11a7\ud7b0-\ud7c6]{0,3}[\u11a8-\u11ff\ud7cb-\ud7fb]{0,3}`;

/**
 * One character as a reader sees it, spelled out because Hermes has no
 * `Intl.Segmenter`: an emoji with what is joined to it, a letter of joined
 * consonants, or a flag's two letters, a Korean syllable or any other code
 * point. Every repeat is bounded, so that a match stays under
 * `MAX_PLAYER_NAME_LENGTH` and endless stacked accents still split somewhere.
 */
const VISIBLE_CHARACTER = new RegExp(
	[
		String.raw`\p{Extended_Pictographic}(?:\u200d\p{Extended_Pictographic}|${EXTEND}){0,9}`,
		String.raw`${CONSONANT}(?:[\p{Mn}\u200d]?${VIRAMA}${CONSONANT}){0,4}${EXTEND}{0,7}`,
		String.raw`(?:[\u{1f1e6}-\u{1f1ff}]{2}|${KOREAN}|.)${EXTEND}{0,9}`,
	].join("|"),
	"gsu",
);

/**
 * Trimmed, and cut to at most `maxLength` UTF-16 units without splitting a
 * character. Half an emoji is not valid text, and Convex refuses to store it;
 * a letter without its vowel sign reads as another syllable.
 */
/** Whether the host removed this participant from the room. */
export function isRemovedParticipant(
	participants: ReadonlyArray<{ _id: string; kickedAt?: number }>,
	participantId: string | undefined,
) {
	return Boolean(
		participants.find((entry) => entry._id === participantId)?.kickedAt,
	);
}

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

/**
 * Whether a seat played a game that keeps no lineup: in Signal Words, whoever
 * is on a team (who joined without picking one only watched, and a row that
 * kept a watcher's role from before it picked one still played); elsewhere,
 * not a watcher. The live quiz goes by who answered instead, and removal by
 * `removedBefore` (`convex/profile.ts`).
 */
export function seatPlayed(
	gameType: string,
	seat: { role: string; seat?: string },
) {
	if (gameType === "signal-words")
		return signalSeatTeam(seat.seat) !== undefined;
	return seat.role !== "watcher";
}

/**
 * Whether the host removed a seat before its game ended, which takes it off
 * the game. One removed after the end keeps its result: the host cannot
 * rewrite a finished game. `endedAt` is unset while the game is on.
 */
export function removedBefore(
	seat: { kickedAt?: number },
	endedAt: number | undefined,
) {
	return (
		seat.kickedAt !== undefined &&
		(endedAt === undefined || seat.kickedAt <= endedAt)
	);
}
