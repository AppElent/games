import { resolveAvatar } from "@arcadeclub/core/avatars";
import { avatarLabel } from "@arcadeclub/core/profile-text";
import { useState } from "react";
import { useMessages } from "#/lib/i18n";
import { Avatar } from "./Avatar";
import { AvatarPicker } from "./AvatarPicker";

/**
 * The player's name and avatar on My games, which opens the picker. A guest
 * passes this browser's `guestId`, which keeps their avatar.
 */
export function ProfileCard({
	name,
	subtitle,
	avatar,
	hue,
	guestId,
}: {
	name: string;
	subtitle: string;
	avatar: Parameters<typeof Avatar>[0]["avatar"];
	hue: Parameters<typeof Avatar>[0]["hue"];
	guestId: string | undefined;
}) {
	const me = useMessages().profile.me;
	const [picking, setPicking] = useState(false);
	const resolved = resolveAvatar(name, { avatar, hue });
	return (
		<section className="club-panel flex items-center gap-4 rounded-2xl p-5">
			<button
				type="button"
				onClick={() => setPicking(true)}
				aria-label={me.changeAvatar}
				className="rounded-full"
			>
				<Avatar name={name} avatar={avatar} hue={hue} size={72} />
			</button>
			<div className="min-w-0">
				<p className="truncate text-2xl font-bold text-[var(--club-text)]">
					{name}
				</p>
				<p className="text-sm text-[var(--club-muted)]">{subtitle}</p>
				<button
					type="button"
					onClick={() => setPicking(true)}
					className="mt-1 min-h-11 text-sm font-bold text-[var(--club-cyan)] hover:underline"
				>
					{resolved.motif
						? avatarLabel(me, resolved.hue, resolved.motif)
						: me.chooseAvatar}
				</button>
			</div>
			{picking ? (
				<AvatarPicker
					name={name}
					avatar={avatar ?? null}
					hue={hue ?? null}
					guestId={guestId}
					onClose={() => setPicking(false)}
				/>
			) : null}
		</section>
	);
}
