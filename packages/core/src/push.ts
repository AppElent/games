/**
 * Push notifications on the phone (APP-1238): the events, the rules the
 * server sends by, and what a push carries for the app to open.
 * designs/notifications/APP-1238-data-model.md.
 */
import { PHONE_TURN_GAME_TYPES, type TurnGameType } from "./friends";
import type { GameType } from "./games";
import { HEARTBEAT_MS, SEAT_SILENT_AFTER_MS } from "./presence";

/** The events a player can get a push for, each with its own switch. */
export const PUSH_EVENTS = [
	"turn",
	"roomJoin",
	"invite",
	"friendRequest",
] as const;
export type PushEvent = (typeof PUSH_EVENTS)[number];

export type PushSettings = Record<PushEvent, boolean>;

/**
 * Every switch starts on: allowing notifications on the phone is the opt-in,
 * the switches only narrow it.
 */
export function resolvePushSettings(
	stored: Partial<PushSettings> | null | undefined,
): PushSettings {
	return {
		turn: stored?.turn ?? true,
		roomJoin: stored?.roomJoin ?? true,
		invite: stored?.invite ?? true,
		friendRequest: stored?.friendRequest ?? true,
	};
}

/**
 * A turn push waits until the player has been away this long: a seat whose
 * screen sent no heartbeat for that long counts as away (`presence.ts`), so a
 * player looking at the game never gets one.
 */
export const PUSH_AWAY_MS = SEAT_SILENT_AFTER_MS;

/**
 * A join push goes once the host has been gone from the room this long: one
 * heartbeat missed, with room for a slow one. Shorter than `PUSH_AWAY_MS`, so a
 * host who shared the code and switched apps hears of a new player quickly; a
 * push that comes while the room is on the phone's screen stays hidden there.
 */
export const PUSH_ROOM_AWAY_MS = HEARTBEAT_MS + 10_000;

/** At most one turn push per game, and one join push per room, per player in this window. */
export const PUSH_REPEAT_MS = 10 * 60_000;

/**
 * How long a waiting turn is watched for its player to go away: past this,
 * a player who sat looking at the game without moving gets no push.
 */
export const TURN_WATCH_MS = 6 * 60 * 60_000;

/** The turn games the phone opens: a turn push for any other could not be tapped into. */
export const PUSH_TURN_GAME_TYPES: ReadonlySet<TurnGameType> =
	PHONE_TURN_GAME_TYPES;

/** The rooms the phone opens, for "someone joined your room". */
export const PUSH_ROOM_GAME_TYPES: ReadonlySet<GameType> = new Set([
	"backgammon",
	"card-games",
	"dice-games",
	"hitster",
	"beat-the-clock",
]);

/** The phones a player may hold tokens for; the oldest goes past this. */
export const MAX_PUSH_DEVICES = 10;

const EXPO_PUSH_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{1,200}\]$/;

/** Whether `token` is an Expo push token, as `getExpoPushTokenAsync` returns one. */
export function isExpoPushToken(token: string) {
	return EXPO_PUSH_TOKEN.test(token);
}

/** What tapping a push opens. */
export type PushTarget =
	| { kind: "game"; gameType: GameType; sessionId: string }
	/** `userId` is the invited account: only that account joins on a tap (APP-2326). */
	| { kind: "invite"; code: string; userId?: string }
	| { kind: "friends" };

const SESSION_ID = /^[a-z0-9]{1,64}$/;
const JOIN_CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const USER_ID = /^[A-Za-z0-9_]{1,64}$/;

/**
 * The target a push's data names, or null for anything else: the app trusts
 * nothing in a notification beyond these shapes.
 */
export function pushTargetOf(data: unknown): PushTarget | null {
	if (typeof data !== "object" || data === null) return null;
	const target = (data as { target?: unknown }).target;
	if (typeof target !== "object" || target === null) return null;
	const { kind, gameType, sessionId, code, userId } = target as Record<
		string,
		unknown
	>;
	if (kind === "friends") return { kind };
	if (kind === "invite" && typeof code === "string" && JOIN_CODE.test(code))
		return typeof userId === "string" && USER_ID.test(userId)
			? { kind, code, userId }
			: { kind, code };
	if (
		kind === "game" &&
		typeof gameType === "string" &&
		PUSH_ROOM_GAME_TYPES.has(gameType as GameType) &&
		typeof sessionId === "string" &&
		SESSION_ID.test(sessionId)
	)
		return { kind, gameType: gameType as GameType, sessionId };
	return null;
}

/** The number on the web tab's title and favicon: everything that waits on the player. */
export type Attention = {
	turns: number;
	joins: number;
	invites: number;
	requests: number;
};

export function attentionTotal(attention: Attention | null | undefined) {
	if (!attention) return 0;
	return (
		attention.turns + attention.joins + attention.invites + attention.requests
	);
}
