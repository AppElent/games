import {
	ROOM_AVATAR_INK,
	ROOM_HUE_FILL,
	roomHue,
	roomInitial,
} from "@arcadeclub/core/room-avatar";

/**
 * A player's disc in a party room and on the TV: their initial on a hue from
 * their name (the design's fallback until R3 avatars ship). Decorative: the
 * name always sits beside it.
 */
export function RoomAvatar({
	name,
	size,
	ring = false,
}: {
	name: string;
	/** Any CSS length, so the TV can size it in its own unit. */
	size: string;
	ring?: boolean;
}) {
	return (
		<span
			aria-hidden="true"
			className="inline-flex shrink-0 items-center justify-center rounded-full font-extrabold"
			style={{
				width: size,
				height: size,
				fontSize: `calc(${size} * 0.45)`,
				background: ROOM_HUE_FILL[roomHue(name)],
				color: ROOM_AVATAR_INK,
				boxShadow: ring
					? "0 0 0 3px var(--club-bg), 0 0 0 6px var(--tv-hue, var(--club-cyan))"
					: undefined,
			}}
		>
			{roomInitial(name)}
		</span>
	);
}
