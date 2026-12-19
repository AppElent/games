import { readJson, writeJson } from "#/lib/games/local-store";

/**
 * Online games taken off this browser's Continue list. The game itself carries
 * on, and its seat stays, so its code or link still brings the player back.
 */
const KEY = "arcade-club.continue.hidden";
/** Older hidden games may come back to the list. */
const LIMIT = 200;

export function hiddenContinueGames(): string[] {
	const stored = readJson<unknown>(KEY, []);
	return Array.isArray(stored)
		? stored.filter((item): item is string => typeof item === "string")
		: [];
}

export function hideContinueGame(sessionId: string) {
	writeJson(
		KEY,
		[
			sessionId,
			...hiddenContinueGames().filter((id) => id !== sessionId),
		].slice(0, LIMIT),
	);
}
