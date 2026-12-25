/**
 * A game moment: its sound (when Sound is on and this phone should play it)
 * and at most one haptic. Screens call `cue("gameWon")` in place of the
 * matching `haptics.*` call, so no moment buzzes twice.
 */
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
import { serverClock } from "../features/sessions/room/use-presence-now";
import { haptics } from "./haptics";
import { playSound, stopWinSounds } from "./sound";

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

export function cue(
	event: SoundEvent,
	{ buzz = true }: { buzz?: boolean } = {},
) {
	cues([event], { buzz });
}

/**
 * One change's moments: anything that starts play again cuts a win short,
 * each sound plays, and only the weightiest moment buzzes.
 */
export function cues(
	events: readonly SoundEvent[],
	{ buzz = true }: { buzz?: boolean } = {},
) {
	if (stopsWinSounds(events)) stopWinSounds();
	const buzzing = buzz ? buzzingCue(events) : null;
	for (const event of events) {
		playSound(event);
		const haptic = HAPTIC_FOR_CUE[event];
		if (haptic && event === buzzing) haptics[haptic]();
	}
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
	return (
		BUZZ_ORDER.find((event) => events.includes(event)) ??
		events.find((event) => HAPTIC_FOR_CUE[event] !== undefined) ??
		null
	);
}

/**
 * Cues each change in a game's `SoundState`. Pass null while the game loads;
 * the first state seen is silent, and so is the first after a new `viewer`
 * (another seat, or a seat found after loading).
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
		cues(soundCues(last, after));
		before.current = { viewer, state: after };
	}, [key, viewer]);
}

/**
 * Cues each of the last five seconds before `endsAt` (server epoch ms). A tick
 * that comes too late, as when the app wakes from the background, is skipped.
 * `turn` names the turn: a pause moves `endsAt` but keeps the turn, so a tick
 * already felt is not repeated on resume.
 */
export function useCountdownCue(
	endsAt: number | null | undefined,
	turn: unknown = endsAt,
) {
	const heard = useRef<{ turn: unknown; tick: number } | null>(null);
	useEffect(() => {
		if (!endsAt) return;
		const timer = setInterval(() => {
			const was = heard.current;
			const last = was && was.turn === turn ? was.tick : null;
			const tick = dueTick(endsAt, serverClock.now(), last);
			if (tick === null) return;
			heard.current = { turn, tick };
			cue("countdown");
		}, COUNTDOWN_POLL_MS);
		return () => clearInterval(timer);
	}, [endsAt, turn]);
}
