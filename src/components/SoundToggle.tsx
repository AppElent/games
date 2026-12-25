import { Volume2, VolumeX } from "lucide-react";
import { useMessages } from "#/lib/i18n";
import { useSoundToggle } from "#/lib/sound";

/**
 * The Sound on/off switch: a pressed button labelled "Sound". The header shows
 * it as an icon; the game pause menu (`variant="menu"`) as a full-width row.
 */
export default function SoundToggle({
	variant = "header",
}: {
	variant?: "header" | "menu";
}) {
	const label = useMessages().common.header.sound;
	const [setting, choose] = useSoundToggle();
	const on = setting === "on";
	const icon = on ? <Volume2 size={18} /> : <VolumeX size={18} />;

	if (variant === "menu") {
		return (
			<button
				type="button"
				onClick={() => choose(on ? "off" : "on")}
				aria-pressed={on}
				className="flex min-h-11 items-center justify-center gap-2 rounded-xl club-btn-outline bg-white/10 px-4 py-2 font-bold text-white"
			>
				{icon}
				{label}
			</button>
		);
	}
	return (
		<button
			type="button"
			onClick={() => choose(on ? "off" : "on")}
			aria-label={label}
			aria-pressed={on}
			title={label}
			className="club-header-button"
		>
			{icon}
		</button>
	);
}
