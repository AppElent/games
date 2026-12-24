import type { AvatarMotif, PlayerHue } from "@arcadeclub/core/avatars";
import type { ReactNode } from "react";
import { Avatar } from "#/components/profile/Avatar";
import { useMessages } from "#/lib/i18n";
import type { Id } from "../../../convex/_generated/dataModel";

export type ListedParticipant = {
	_id: Id<"sessionParticipants">;
	displayName: string;
	role: "host" | "player" | "watcher";
	seat?: string;
	kickedAt?: number;
	avatar?: AvatarMotif;
	hue?: PlayerHue;
};

/**
 * Shared player list, without kicked players. `renderActions` adds controls
 * after a row's role, such as a host's moderation buttons. `awayIds` marks the
 * players who went quiet, in a room that sends heartbeats.
 */
export function ParticipantList({
	participants,
	renderActions,
	awayIds,
}: {
	participants: ListedParticipant[];
	renderActions?: (participant: ListedParticipant) => ReactNode;
	awayIds?: ReadonlySet<string>;
}) {
	const messages = useMessages();
	const roleLabel = (role: ListedParticipant["role"]): string => {
		if (role === "host") {
			return messages.common.session.host;
		}
		if (role === "watcher") {
			return messages.common.participants.watcher;
		}
		return messages.common.participants.player;
	};
	// The host's "host" seat names a role, and an older room's former host may
	// still hold it, so the role decides that label.
	const visible = participants.filter((participant) => !participant.kickedAt);
	return (
		<div className="club-panel rounded-lg p-4">
			<h2 className="mb-3 club-panel-heading">
				{messages.common.participants.heading}
			</h2>
			<ul className="space-y-2">
				{visible.map((participant) => (
					<li
						key={participant._id}
						className="flex items-center justify-between gap-2 rounded-md bg-white/5 px-3 py-2 text-sm"
					>
						<span className="flex min-w-0 items-center gap-2">
							<Avatar
								name={participant.displayName}
								avatar={participant.avatar}
								hue={participant.hue}
								size={28}
							/>
							<span className="min-w-0 truncate font-semibold text-white">
								{participant.displayName}
							</span>
						</span>
						<span className="flex shrink-0 items-center gap-2 text-slate-400">
							{participant.seat && participant.seat !== "host"
								? participant.seat
								: roleLabel(participant.role)}
							{awayIds?.has(participant._id)
								? ` · ${messages.common.session.away}`
								: null}
							{renderActions?.(participant)}
						</span>
					</li>
				))}
			</ul>
		</div>
	);
}
