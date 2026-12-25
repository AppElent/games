import { SOUND_METADATA_KEY, type SoundSetting } from "@arcadeclub/core/sound";
import { useUser } from "@clerk/react";
import { setSoundSetting, useSoundSetting } from "./setting";

/** The Sound setting and a setter that also saves it to the account. */
export function useSoundToggle(): [SoundSetting, (next: SoundSetting) => void] {
	const setting = useSoundSetting();
	const { user } = useUser();
	function choose(next: SoundSetting) {
		setSoundSetting(next);
		user
			?.update({
				unsafeMetadata: { ...user.unsafeMetadata, [SOUND_METADATA_KEY]: next },
			})
			.catch(() => {
				// Non-fatal: the setting already applies in this browser.
			});
	}
	return [setting, choose];
}
