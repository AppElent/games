/**
 * The first-game coach on this phone: which tip to show now, and what the
 * phone remembers of the tips it showed (see `@arcadeclub/core/coach`).
 */
import {
	type CoachGame,
	type CoachMemory,
	coachProgress,
	coachStep,
	endCoachGame,
	parseCoachMemory,
	resetCoach,
	skipCoach,
} from "@arcadeclub/core/coach";
import { useAuth } from "@clerk/expo";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../convex/api";
import { useQuery } from "../../convex/query-cache";
import { readJson, STORAGE_KEYS, writeJson } from "../../storage/local-store";
import { useBackendAuthReady } from "../sessions/use-backend-auth-ready";

type Listener = () => void;

const listeners = new Set<Listener>();

/**
 * Progress the store would not take (full, blocked or missing). The coach
 * keeps going from here, so a failed save does not bring a tip back or retry.
 */
let unsaved: CoachMemory | null = null;

function readMemory(): CoachMemory {
	return unsaved ?? readJson(STORAGE_KEYS.coach, parseCoachMemory) ?? {};
}

/**
 * Saves `memory` and tells every other coach on the page. The `writer` is not
 * told: it already acted on this memory, and re-running it would only repeat
 * the same write.
 */
function writeMemory(memory: CoachMemory, writer?: Listener) {
	unsaved = writeJson(STORAGE_KEYS.coach, memory) ? null : memory;
	for (const listener of listeners) if (listener !== writer) listener();
}

/** "Show tips again": every tip of `game` comes back. */
export function resetCoachTips(game: CoachGame) {
	writeMemory(resetCoach(readMemory(), game));
}

/**
 * Whether the signed-in account has finished a game of `game`, so it needs no
 * first-game tips; undefined while that is not known yet. A guest has not.
 */
export function useFinishedCoachGame(game: CoachGame): boolean | undefined {
	const { isLoaded } = useAuth();
	const { isSignedIn, ready, loading } = useBackendAuthReady();
	const games = useQuery(api.sessions.finishedCoachGames, ready ? {} : "skip");
	if (!isLoaded || loading) return undefined;
	if (!isSignedIn || !ready) return false;
	return games?.includes(game);
}

/**
 * The tip to show for `game`, given the tips whose situation holds now
 * (`situations`, most important first). `gameKey` tells one game from the
 * next; null shows nothing, for a game the coach does not cover. `over` is
 * true once that game has ended, so a rematch counts as a second game. A
 * signed-in player who has finished a game of `game` gets no tips (none show
 * until their account's games are known), unless they chose "Show tips again".
 */
export function useCoach<T extends string>(
	game: CoachGame,
	gameKey: string | null,
	situations: readonly T[],
	over = false,
) {
	const [showing, setShowing] = useState<T | null>(null);
	const showingRef = useRef<T | null>(null);
	const [version, setVersion] = useState(0);
	const [listener] = useState<Listener>(
		() => () => setVersion((value) => value + 1),
	);
	const holding = situations.join(" ");
	const finished = useFinishedCoachGame(game);

	useEffect(() => {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	}, [listener]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `holding` stands for `situations`; `version` re-reads the memory after a reset.
	useEffect(() => {
		const show = (tip: T | null) => {
			showingRef.current = tip;
			setShowing(tip);
		};
		if (gameKey === null) {
			show(null);
			return;
		}
		const memory = readMemory();
		const progress = coachProgress(memory, game);
		if (over) {
			const ended = endCoachGame(progress, gameKey);
			if (ended !== progress) {
				writeMemory({ ...memory, [game]: ended }, listener);
			}
			show(null);
			return;
		}
		if (finished === undefined) {
			show(null);
			return;
		}
		const step = coachStep(
			progress,
			gameKey,
			situations,
			showingRef.current,
			finished,
		);
		if (step.progress !== progress) {
			writeMemory({ ...memory, [game]: step.progress }, listener);
		}
		show(step.showing);
	}, [game, gameKey, holding, over, finished, version, listener]);

	const dismiss = useCallback(() => {
		showingRef.current = null;
		setShowing(null);
	}, []);

	const skip = useCallback(() => {
		const memory = readMemory();
		showingRef.current = null;
		setShowing(null);
		writeMemory(
			{ ...memory, [game]: skipCoach(coachProgress(memory, game)) },
			listener,
		);
	}, [game, listener]);

	return { tip: showing, dismiss, skip };
}
