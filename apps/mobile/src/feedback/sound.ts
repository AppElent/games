/**
 * Plays the shared sound effects (`packages/core/sounds`) with expo-audio.
 * Effects use the iOS "ambient" behaviour: the silent switch mutes them and
 * they mix with other apps' audio instead of stopping it. Each sound gets one
 * player, made on its first play and reused, as expo-audio advises for short
 * effects. Every call is fire-and-forget: a sound that fails is silence.
 */
import {
	SOUND_EVENTS,
	type SoundEvent,
	WIN_SOUNDS,
} from "@arcadeclub/core/sound";
import {
	type AudioPlayer,
	type AudioSource,
	createAudioPlayer,
	setAudioModeAsync,
} from "expo-audio";
import { bestEffort } from "../observability/report";
import { onSoundSetting, soundIsOn } from "./sound-setting";

const SOURCES: Record<SoundEvent, AudioSource> = {
	deal: require("@arcadeclub/core/sounds/deal.mp3"),
	playCard: require("@arcadeclub/core/sounds/play-card.mp3"),
	diceRoll: require("@arcadeclub/core/sounds/dice-roll.mp3"),
	yourTurn: require("@arcadeclub/core/sounds/your-turn.mp3"),
	countdown: require("@arcadeclub/core/sounds/countdown.mp3"),
	wordGuessed: require("@arcadeclub/core/sounds/word-guessed.mp3"),
	correctPlacement: require("@arcadeclub/core/sounds/correct-placement.mp3"),
	roundWon: require("@arcadeclub/core/sounds/round-won.mp3"),
	gameWon: require("@arcadeclub/core/sounds/game-won.mp3"),
	error: require("@arcadeclub/core/sounds/error.mp3"),
};

/** The "ambient" session: muted by the silent switch, mixed with other audio. */
export const AMBIENT_AUDIO_MODE = {
	playsInSilentMode: false,
	interruptionMode: "mixWithOthers",
	shouldPlayInBackground: false,
	allowsRecording: false,
} as const;

/** True once the ambient session is set; until then sounds wait for it. */
let ready = false;
let preparing: Promise<void> | null = null;
const players = new Map<SoundEvent, AudioPlayer>();
/** Rises on each stop of the win sounds; a win still waiting checks it. */
let winStops = 0;

function player(event: SoundEvent): AudioPlayer {
	let found = players.get(event);
	if (!found) {
		found = createAudioPlayer(SOURCES[event]);
		players.set(event, found);
	}
	return found;
}

function pause(events: readonly SoundEvent[]) {
	for (const event of events) {
		try {
			players.get(event)?.pause();
		} catch {
			// A player that is gone has nothing to stop.
		}
	}
}

/** Cuts a win sound short, so it never runs into the next round. */
export function stopWinSounds() {
	winStops += 1;
	pause(WIN_SOUNDS);
}

// Sound off cuts whatever is playing.
onSoundSetting((setting) => {
	if (setting === "off") pause(SOUND_EVENTS);
});

/**
 * Puts the app in the ambient session. The root layout calls it at start-up;
 * no sound plays before it lands, so every one obeys the silent switch. A
 * failure lets the next sound try again.
 */
export function prepareAudio(): Promise<void> {
	preparing ??= Promise.resolve()
		.then(() => setAudioModeAsync(AMBIENT_AUDIO_MODE))
		.then(
			() => {
				ready = true;
			},
			(error: unknown) => {
				preparing = null;
				throw error;
			},
		);
	return preparing;
}

function start(event: SoundEvent) {
	try {
		const sound = player(event);
		bestEffort(sound.seekTo(0));
		sound.play();
	} catch {
		// No audio on this device: the haptic still says it.
	}
}

/** Plays one sound now; skipped with Sound off. */
export function playSound(event: SoundEvent) {
	if (!soundIsOn()) return;
	if (ready) {
		start(event);
		return;
	}
	// Sound may have gone off, or the next round cut the win, while the
	// session was being set.
	const stops = winStops;
	const win = WIN_SOUNDS.includes(event);
	bestEffort(
		prepareAudio().then(() => {
			if (!soundIsOn() || (win && stops !== winStops)) return;
			start(event);
		}),
	);
}
