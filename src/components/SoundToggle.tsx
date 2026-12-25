import { Volume2, VolumeX } from "lucide-react";
import { useMessages } from "#/lib/i18n";
import { useSoundToggle } from "#/lib/sound";

export default function SoundToggle() {
	const copy = useMessages().common.header;
	const [setting, choose] = useSoundToggle();
	const on = setting === "on";
	const label = on ? copy.soundOn : copy.soundOff;

	return (
		<button
			type="button"
			onClick={() => choose(on ? "off" : "on")}
			aria-label={label}
			aria-pressed={on}
			title={label}
			className="club-header-button"
		>
			{on ? <Volume2 size={18} /> : <VolumeX size={18} />}
		</button>
	);
}
