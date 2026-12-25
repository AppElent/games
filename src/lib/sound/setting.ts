import {
	readSoundSetting,
	SOUND_METADATA_KEY,
	type SoundSetting,
} from "@arcadeclub/core/sound";
import { useSyncExternalStore } from "react";

/**
 * The Sound on/off setting in this browser. localStorage holds it; Clerk
 * `unsafeMetadata.sound` carries it across devices (`SoundSync`).
 */
const STORAGE_KEY = SOUND_METADATA_KEY;
const listeners = new Set<() => void>();

export function getSoundSetting(): SoundSetting {
	if (typeof window === "undefined") return "on";
	try {
		return readSoundSetting(window.localStorage.getItem(STORAGE_KEY));
	} catch {
		return "on";
	}
}

export function setSoundSetting(next: SoundSetting) {
	try {
		window.localStorage.setItem(STORAGE_KEY, next);
	} catch {
		// Private mode: the setting lasts until the page closes.
	}
	current = next;
	for (const listener of listeners) listener();
}

let current: SoundSetting | null = null;

function snapshot(): SoundSetting {
	current ??= getSoundSetting();
	return current;
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function useSoundSetting(): SoundSetting {
	return useSyncExternalStore(subscribe, snapshot, () => "on");
}

export function soundIsOn(): boolean {
	return snapshot() === "on";
}
