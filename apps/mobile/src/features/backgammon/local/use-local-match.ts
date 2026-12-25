/**
 * A match on this phone as React state, saved after every change. Against
 * the computer it also plays the computer's side, one roll or checker at a
 * time so the player can follow it.
 */
import {
	type BackgammonStep,
	rollBackgammonDice,
} from "@arcadeclub/core/backgammon";
import {
	type BackgammonComputer,
	COMPUTER_COLOR,
	computerAction,
	isComputerTurn,
	type LocalMatch,
	type LocalMatchAction,
	newLocalMatch,
	reduceLocalMatch,
	restartLocalMatch,
} from "@arcadeclub/core/backgammon-local";
import { localBackgammonSoundState } from "@arcadeclub/core/backgammon-sound";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSoundCues } from "../../../feedback/cue";
import {
	type LocalMatchMode,
	readLocalMatch,
	writeLocalMatch,
} from "./local-match-store";

/** A match against the computer opened without one set up plays at Normal. */
const FALLBACK_COMPUTER: BackgammonComputer = {
	color: COMPUTER_COLOR,
	strength: "normal",
};

/** How long the computer waits before each roll or checker. */
export const COMPUTER_PACE_MS = 650;

export function useLocalMatch(mode: LocalMatchMode = "local") {
	const [match, setMatch] = useState<LocalMatch>(
		() =>
			readLocalMatch(mode) ??
			newLocalMatch(
				Date.now(),
				undefined,
				mode === "computer" ? FALLBACK_COMPUTER : undefined,
			),
	);
	/** The rest of the turn the computer chose, played one step at a time. */
	const queue = useRef<BackgammonStep[]>([]);

	useEffect(() => {
		writeLocalMatch(match);
	}, [match]);

	useSoundCues(localBackgammonSoundState(match));

	useEffect(() => {
		if (!isComputerTurn(match)) return;
		const timer = setTimeout(() => {
			const next = computerAction(match, queue.current, Math.random);
			if (!next) return;
			queue.current = next.queue;
			setMatch((current) =>
				current === match
					? reduceLocalMatch(current, next.action, Date.now())
					: current,
			);
		}, COMPUTER_PACE_MS);
		return () => clearTimeout(timer);
	}, [match]);

	const dispatch = useCallback((action: LocalMatchAction) => {
		setMatch((current) => reduceLocalMatch(current, action, Date.now()));
	}, []);

	/** A restart from the board keeps the options and the computer; `startNewLocalMatch` does not. */
	const restartKeepingOptions = useCallback(() => {
		queue.current = [];
		const now = Date.now();
		const dice = rollBackgammonDice();
		setMatch((current) => restartLocalMatch(current, now, dice));
	}, []);

	return { match, dispatch, restartKeepingOptions };
}
