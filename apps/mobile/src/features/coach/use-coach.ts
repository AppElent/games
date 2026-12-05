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
import { useCallback, useEffect, useRef, useState } from "react";
import { readJson, STORAGE_KEYS, writeJson } from "../../storage/local-store";

const listeners = new Set<() => void>();

function readMemory(): CoachMemory {
	return readJson(STORAGE_KEYS.coach, parseCoachMemory) ?? {};
}

function writeMemory(memory: CoachMemory) {
	writeJson(STORAGE_KEYS.coach, memory);
	for (const listener of listeners) listener();
}

/** "Show tips again": every tip of `game` comes back. */
export function resetCoachTips(game: CoachGame) {
	writeMemory(resetCoach(readMemory(), game));
}

/**
 * The tip to show for `game`, given the tips whose situation holds now
 * (`situations`, most important first). `gameKey` tells one game from the
 * next; null shows nothing, for a game the coach does not cover. `over` is
 * true once that game has ended, so a rematch counts as a second game.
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
	const holding = situations.join(" ");

	useEffect(() => {
		const listener = () => setVersion((value) => value + 1);
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	}, []);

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
			if (ended !== progress) writeMemory({ ...memory, [game]: ended });
			show(null);
			return;
		}
		const step = coachStep(progress, gameKey, situations, showingRef.current);
		if (step.progress !== progress) {
			writeMemory({ ...memory, [game]: step.progress });
		}
		show(step.showing);
	}, [game, gameKey, holding, over, version]);

	const dismiss = useCallback(() => {
		showingRef.current = null;
		setShowing(null);
	}, []);

	const skip = useCallback(() => {
		const memory = readMemory();
		showingRef.current = null;
		setShowing(null);
		writeMemory({ ...memory, [game]: skipCoach(coachProgress(memory, game)) });
	}, [game]);

	return { tip: showing, dismiss, skip };
}
