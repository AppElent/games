/**
 * The screen each online room opens on this phone, for links that name a
 * room by its game and session: a friend's "Your turn" row, a tapped push.
 * A game the phone does not offer (chess, connect four) has none.
 */
import type { GameType } from "@arcadeclub/core/games";
import type { Href } from "expo-router";

const ROOM_PATHS = {
	"card-games": "/cards/table/[sessionId]",
	"dice-games": "/dice/table/[sessionId]",
	backgammon: "/backgammon/online/[sessionId]",
	hitster: "/hitster/[sessionId]",
	"beat-the-clock": "/beat-the-clock/[sessionId]",
} as const;

type RoomGameType = keyof typeof ROOM_PATHS;

function isRoomGame(gameType: string): gameType is RoomGameType {
	return Object.hasOwn(ROOM_PATHS, gameType);
}

export function roomHref(gameType: GameType, sessionId: string): Href | null {
	if (!isRoomGame(gameType)) return null;
	return { pathname: ROOM_PATHS[gameType], params: { sessionId } };
}

/** The path `usePathname` reports while that room's screen is open. */
export function roomPath(gameType: GameType, sessionId: string): string | null {
	if (!isRoomGame(gameType)) return null;
	return ROOM_PATHS[gameType].replace(
		"[sessionId]",
		encodeURIComponent(sessionId),
	);
}
