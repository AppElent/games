/**
 * A game moment: its sound (when Sound is on and this phone should play it)
 * and at most one haptic. Screens call `cue("gameWon")` in place of the
 * matching `haptics.*` call, so no moment buzzes twice.
 */
import {
	countdownDelays,
	playsHere,
	type SoundEvent,
	type SoundState,
	soundCues,
} from "@arcadeclub/core/sound";
import { useEffect, useRef } from "react";
import { haptics } from "./haptics";
import { playSound } from "./sound";

type HapticName = keyof typeof haptics;

/**
 * The one haptic each moment fires. Deal, play card and dice roll have none:
 * the player's own move already buzzes (`moveMade`) where they tap.
 */
export const HAPTIC_FOR_CUE: Partial<Record<SoundEvent, HapticName>> = {
	yourTurn: "turnArrived",
	countdown: "countdownTick",
	wordGuessed: "pointScored",
	correctPlacement: "pointScored",
	roundWon: "roundWon",
	gameWon: "gameWon",
	error: "actionFailed",
};

/** Whether a party room's TV screen is open: its room-wide sounds play there. */
export type CuePlace = { tvOpen?: boolean };

export function cue(
	event: SoundEvent,
	place: CuePlace = {},
	{ buzz = true }: { buzz?: boolean } = {},
) {
	if (playsHere(event, { onTv: false, tvOpen: place.tvOpen ?? false })) {
		playSound(event);
	}
	const haptic = HAPTIC_FOR_CUE[event];
	if (haptic && buzz) haptics[haptic]();
}

/** When one change makes several sounds, only the weightiest buzzes. */
const BUZZ_ORDER: readonly SoundEvent[] = [
	"gameWon",
	"roundWon",
	"correctPlacement",
	"wordGuessed",
	"yourTurn",
];

export function buzzingCue(events: readonly SoundEvent[]): SoundEvent | null {
	return BUZZ_ORDER.find((event) => events.includes(event)) ?? null;
}

/**
 * Cues each change in a game's `SoundState`. Pass null while the game loads;
 * the first state seen is silent.
 */
export function useSoundCues(state: SoundState | null, place: CuePlace = {}) {
	const before = useRef<SoundState | null>(null);
	// The state is a fresh object each render; its contents are what changed.
	const key = state ? JSON.stringify(state) : null;
	const { tvOpen } = place;
	useEffect(() => {
		if (key === null) return;
		const after = JSON.parse(key) as SoundState;
		const events = soundCues(before.current, after);
		const buzzing = buzzingCue(events);
		for (const event of events) {
			cue(event, { tvOpen }, { buzz: event === buzzing });
		}
		before.current = after;
	}, [key, tvOpen]);
}

/** Cues each of the last five seconds before `endsAt` (epoch ms). */
export function useCountdownCue(
	endsAt: number | null | undefined,
	place: CuePlace = {},
) {
	const { tvOpen } = place;
	useEffect(() => {
		if (!endsAt) return;
		// Deadlines are server time; like the timers these screens show, the
		// ticks read the phone's clock as close enough.
		const timers = countdownDelays(endsAt, Date.now()).map((delay) =>
			setTimeout(() => cue("countdown", { tvOpen }), delay),
		);
		return () => {
			for (const timer of timers) clearTimeout(timer);
		};
	}, [endsAt, tvOpen]);
}
