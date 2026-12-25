import { reconcileSound, SOUND_METADATA_KEY } from "@arcadeclub/core/sound";
import { metadataWritePending } from "@arcadeclub/core/user-metadata";
import { useUser } from "@clerk/react";
import { useEffect } from "react";
import { unlockOnFirstGesture } from "./player";
import { getSoundSetting, setSoundSetting } from "./setting";

/**
 * Starts the audio on the first gesture, and on sign-in takes the Sound
 * setting stored in Clerk `unsafeMetadata`, as `ThemeSync` does for the theme.
 * Renders nothing.
 */
export function SoundSync() {
	const { isLoaded, isSignedIn, user } = useUser();

	useEffect(() => unlockOnFirstGesture(), []);

	useEffect(() => {
		// A choice still saving outranks the account's older copy.
		if (!isLoaded || !isSignedIn || !user || metadataWritePending()) return;
		const next = reconcileSound(
			user.unsafeMetadata?.[SOUND_METADATA_KEY],
			getSoundSetting(),
		);
		if (next) setSoundSetting(next);
	}, [isLoaded, isSignedIn, user]);

	return null;
}
