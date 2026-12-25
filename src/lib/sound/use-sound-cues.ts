import {
	countdownDelays,
	playsHere,
	type SoundEvent,
	type SoundState,
	soundCues,
} from "@arcadeclub/core/sound";
import { useEffect, useRef } from "react";
import { playSound } from "./player";

/** Where a screen is: a party room's TV, and whether that room has one open. */
export type SoundPlace = { onTv?: boolean; tvOpen?: boolean };

export function playCue(event: SoundEvent, place: SoundPlace = {}) {
	if (
		playsHere(event, {
			onTv: place.onTv ?? false,
			tvOpen: place.tvOpen ?? false,
		})
	) {
		playSound(event);
	}
}

/**
 * Plays the sounds for each change in a game's `SoundState`. Pass null while
 * the game is loading; the first state seen makes no sound.
 */
export function useSoundCues(state: SoundState | null, place: SoundPlace = {}) {
	const before = useRef<SoundState | null>(null);
	// The state is a fresh object each render; its contents are what changed.
	const key = state ? JSON.stringify(state) : null;
	const { onTv, tvOpen } = place;
	useEffect(() => {
		if (key === null) return;
		const after = JSON.parse(key) as SoundState;
		for (const cue of soundCues(before.current, after)) {
			playCue(cue, { onTv, tvOpen });
		}
		before.current = after;
	}, [key, onTv, tvOpen]);
}

/** Ticks through the last five seconds before `endsAt` (epoch ms on `now`). */
export function useCountdownSound(
	endsAt: number | null | undefined,
	place: SoundPlace = {},
	/** The clock `endsAt` is on, such as the server's. */
	now: () => number = Date.now,
) {
	const { onTv, tvOpen } = place;
	useEffect(() => {
		if (!endsAt) return;
		const timers = countdownDelays(endsAt, now()).map((delay) =>
			setTimeout(() => playCue("countdown", { onTv, tvOpen }), delay),
		);
		return () => {
			for (const timer of timers) clearTimeout(timer);
		};
	}, [endsAt, onTv, tvOpen, now]);
}
