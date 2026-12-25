/**
 * Plays the shared sound effects in the browser. Nothing loads or plays until
 * the first click, tap or key press on the page (`unlockOnFirstGesture`), so
 * the autoplay policy never logs a warning. A sound that has not loaded yet,
 * or Sound off, is silently skipped. Audio the browser suspends later (a call,
 * another app on iOS) starts again on the next gesture.
 */
import {
	SOUND_EVENTS,
	type SoundEvent,
	WIN_SOUNDS,
} from "@arcadeclub/core/sound";
import correctPlacement from "@arcadeclub/core/sounds/correct-placement.mp3?url";
import countdown from "@arcadeclub/core/sounds/countdown.mp3?url";
import deal from "@arcadeclub/core/sounds/deal.mp3?url";
import diceRoll from "@arcadeclub/core/sounds/dice-roll.mp3?url";
import error from "@arcadeclub/core/sounds/error.mp3?url";
import gameWon from "@arcadeclub/core/sounds/game-won.mp3?url";
import playCard from "@arcadeclub/core/sounds/play-card.mp3?url";
import roundWon from "@arcadeclub/core/sounds/round-won.mp3?url";
import wordGuessed from "@arcadeclub/core/sounds/word-guessed.mp3?url";
import yourTurn from "@arcadeclub/core/sounds/your-turn.mp3?url";
import { onSoundSetting, soundIsOn } from "./setting";

const URLS: Record<SoundEvent, string> = {
	deal,
	playCard,
	diceRoll,
	yourTurn,
	countdown,
	wordGuessed,
	correctPlacement,
	roundWon,
	gameWon,
	error,
};

let context: AudioContext | null = null;
let watching = false;
const buffers = new Map<SoundEvent, AudioBuffer>();
/** Every sound still playing, and which of them are wins. */
const playing = new Set<AudioBufferSourceNode>();
const ringing = new Set<AudioBufferSourceNode>();

function audioContextClass(): typeof AudioContext | undefined {
	return (
		window.AudioContext ??
		(window as unknown as { webkitAudioContext?: typeof AudioContext })
			.webkitAudioContext
	);
}

async function load(ctx: AudioContext, event: SoundEvent) {
	const response = await fetch(URLS[event]);
	const data = await response.arrayBuffer();
	buffers.set(event, await ctx.decodeAudioData(data));
}

function unlock() {
	if (!context) {
		if (!watching) {
			watching = true;
			// Sound off cuts whatever is playing.
			onSoundSetting((setting) => {
				if (setting === "off") stopAll();
			});
		}
		const Ctor = audioContextClass();
		if (!Ctor) return;
		context = new Ctor();
		const ctx = context;
		for (const event of SOUND_EVENTS) {
			// A file that fails to load just stays silent.
			load(ctx, event).catch(() => {});
		}
	}
	// Safari reports "interrupted" after a call or an app switch.
	if (context.state !== "running") context.resume().catch(() => {});
}

// Some browsers count only the end of a tap (pointerup, touchend, click) as
// the gesture that may start audio.
const GESTURES = [
	"pointerdown",
	"pointerup",
	"touchend",
	"click",
	"keydown",
] as const;

/**
 * Starts the audio on the first user gesture, and starts it again on any
 * later gesture once the browser has suspended it. Returns a cleanup.
 */
export function unlockOnFirstGesture(): () => void {
	const onGesture = () => {
		if (context?.state !== "running") unlock();
	};
	for (const name of GESTURES) {
		document.addEventListener(name, onGesture, true);
	}
	return () => {
		for (const name of GESTURES) {
			document.removeEventListener(name, onGesture, true);
		}
	};
}

function stop(sources: Set<AudioBufferSourceNode>) {
	for (const source of [...sources]) {
		try {
			source.stop();
		} catch {
			// Already ended.
		}
		playing.delete(source);
		ringing.delete(source);
	}
}

/** Cuts a win sound short, so it never runs into the next round. */
export function stopWinSounds() {
	stop(ringing);
}

function stopAll() {
	stop(playing);
}

/** Plays one sound now; skipped with Sound off or before it has loaded. */
export function playSound(event: SoundEvent) {
	if (!soundIsOn() || !context || context.state !== "running") return;
	const buffer = buffers.get(event);
	if (!buffer) return;
	const source = context.createBufferSource();
	source.buffer = buffer;
	source.connect(context.destination);
	playing.add(source);
	if (WIN_SOUNDS.includes(event)) ringing.add(source);
	source.onended = () => {
		playing.delete(source);
		ringing.delete(source);
	};
	source.start();
}
