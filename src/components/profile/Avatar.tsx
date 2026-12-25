import {
	type AvatarMotif,
	avatarSvg,
	type PlayerHue,
	resolveAvatar,
} from "@arcadeclub/core/avatars";

/**
 * A player's avatar: their motif on their hue, or the first letter of their
 * name on a hue picked from it when they chose none. Decorative: the name
 * next to it says who it is.
 */
export function Avatar({
	name,
	avatar,
	hue,
	size = 32,
	className = "",
}: {
	name: string;
	avatar?: AvatarMotif | null;
	hue?: PlayerHue | null;
	size?: number | string;
	className?: string;
}) {
	const svg = avatarSvg(resolveAvatar(name, { avatar, hue }));
	return (
		<img
			src={`data:image/svg+xml,${encodeURIComponent(svg)}`}
			alt=""
			style={{ width: size, height: size }}
			className={`shrink-0 rounded-full ${className}`}
		/>
	);
}
