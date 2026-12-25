/**
 * The Sound on/off setting on this phone. The local store holds it; Clerk
 * `unsafeMetadata.sound` carries it across devices and to the web
 * (`useSoundSync`). Turning sound off leaves haptics on.
 */
import {
	readSoundSetting,
	reconcileSound,
	SOUND_METADATA_KEY,
	type SoundSetting,
} from "@arcadeclub/core/sound";
import {
	metadataWritePending,
	patchUserMetadata,
} from "@arcadeclub/core/user-metadata";
import { useUser } from "@clerk/expo";
import { useEffect, useSyncExternalStore } from "react";
import { readText, STORAGE_KEYS, writeText } from "../storage/local-store";

const listeners = new Set<() => void>();
let current: SoundSetting | null = null;

function snapshot(): SoundSetting {
	current ??= readSoundSetting(readText(STORAGE_KEYS.sound));
	return current;
}

function setSoundSetting(next: SoundSetting) {
	writeText(STORAGE_KEYS.sound, next);
	current = next;
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** Calls `react` with each new setting. */
export function onSoundSetting(react: (setting: SoundSetting) => void) {
	return subscribe(() => react(snapshot()));
}

export function soundIsOn(): boolean {
	return snapshot() === "on";
}

/** The Sound setting and a setter that also saves it to the account. */
export function useSoundSetting(): [
	SoundSetting,
	(next: SoundSetting) => void,
] {
	const setting = useSyncExternalStore(subscribe, snapshot);
	const { user } = useUser();
	function choose(next: SoundSetting) {
		setSoundSetting(next);
		if (!user) return;
		patchUserMetadata(user, { [SOUND_METADATA_KEY]: next }).catch(() => {
			// Non-fatal: the setting already applies on this phone.
		});
	}
	return [setting, choose];
}

/** On sign-in, takes the setting stored on the account. */
export function useSoundSync() {
	const { isLoaded, isSignedIn, user } = useUser();
	useEffect(() => {
		// A choice still saving outranks the account's older copy.
		if (!isLoaded || !isSignedIn || !user || metadataWritePending()) return;
		const next = reconcileSound(
			user.unsafeMetadata?.[SOUND_METADATA_KEY],
			snapshot(),
		);
		if (next) setSoundSetting(next);
	}, [isLoaded, isSignedIn, user]);
}
