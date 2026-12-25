import {
	COUNTDOWN_POLL_MS,
	dueTick,
	leavesWin,
	type SoundEvent,
	type SoundState,
	soundCues,
	stopsWinSounds,
} from "@arcadeclub/core/sound";
import { useEffect, useRef } from "react";
import { playSound, stopWinSounds } from "./player";

/** Plays one change's sounds; anything that starts play again cuts a win short. */
export function playCues(events: readonly SoundEvent[]) {
	if (stopsWinSounds(events)) stopWinSounds();
	for (const event of events) playSound(event);
}

/** Plays a single moment, such as an error or a solved puzzle. */
export function playCue(event: SoundEvent) {
	playCues([event]);
}

/**
 * Plays the sounds for each change in a game's `SoundState`. Pass null while
 * the game is loading; the first state seen makes no sound. A new `viewer`
 * (another seat, or a seat found after loading) starts over silently.
 */
export function useSoundCues(state: SoundState | null, viewer?: string | null) {
	const before = useRef<{ viewer: unknown; state: SoundState } | null>(null);
	// The state is a fresh object each render; its contents are what changed.
	const key = state ? JSON.stringify(state) : null;
	useEffect(() => {
		if (key === null) return;
		const after = JSON.parse(key) as SoundState;
		const prev = before.current;
		const last = prev && prev.viewer === viewer ? prev.state : null;
		if (leavesWin(last, after)) stopWinSounds();
		playCues(soundCues(last, after));
		before.current = { viewer, state: after };
	}, [key, viewer]);
}

/**
 * Ticks through the last five seconds before `endsAt` (epoch ms on `now`). A
 * tick that comes too late, as when a hidden tab wakes, is skipped. `turn`
 * names the turn: a pause moves `endsAt` but keeps the turn, so a tick already
 * heard is not heard again on resume.
 */
export function useCountdownSound(
	endsAt: number | null | undefined,
	/** The clock `endsAt` is on, such as the server's. */
	now: () => number = Date.now,
	turn: unknown = endsAt,
) {
	const heard = useRef<{ turn: unknown; tick: number } | null>(null);
	useEffect(() => {
		if (!endsAt) return;
		const timer = setInterval(() => {
			const was = heard.current;
			const last = was && was.turn === turn ? was.tick : null;
			const tick = dueTick(endsAt, now(), last);
			if (tick === null) return;
			heard.current = { turn, tick };
			playCue("countdown");
		}, COUNTDOWN_POLL_MS);
		return () => clearInterval(timer);
	}, [endsAt, now, turn]);
}
