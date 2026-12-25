/**
 * "Invite a friend" for a room's host: friends and the people they last
 * played with, each a tap from an invite that shows on their My games. Only
 * the signed-in host of an open room with a code sees it; the server checks
 * the same and the hourly limit.
 */
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { Send } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useErrorMessage } from "#/lib/games/errors";
import { useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { ErrorNotice } from "../beat-the-clock/ClockBits";
import { Avatar } from "./Avatar";
import { Sheet } from "./Sheet";

/** The room to invite to, and whether the viewer hosts it. */
export type InviteSession = {
	sessionId: Id<"gameSessions">;
	isHost: boolean;
	status: string;
	joinCode?: string | null;
};

export function InviteFriendsButton({
	session,
	className = "club-btn-outline inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold text-[var(--club-text)]",
}: {
	session: InviteSession;
	className?: string;
}) {
	const copy = useMessages().profile.friends.invite;
	const { isAuthenticated } = useConvexAuth();
	const [open, setOpen] = useState(false);
	const roomOpen =
		(session.status === "lobby" || session.status === "active") &&
		Boolean(session.joinCode);
	if (!isAuthenticated || !session.isHost || !roomOpen) return null;
	return (
		<>
			<button type="button" onClick={() => setOpen(true)} className={className}>
				<Send className="h-4 w-4" aria-hidden="true" />
				{copy.action}
			</button>
			{open ? (
				<InviteFriendsDialog
					sessionId={session.sessionId}
					onClose={() => setOpen(false)}
				/>
			) : null}
		</>
	);
}

type Target =
	| { key: string; playerId: Id<"playerProfiles"> }
	| { key: string; seatId: Id<"sessionParticipants"> };

function InviteFriendsDialog({
	sessionId,
	onClose,
}: {
	sessionId: Id<"gameSessions">;
	onClose: () => void;
}) {
	const copy = useMessages().profile.friends;
	const errorMessage = useErrorMessage();
	const id = useId();
	const close = useRef<HTMLButtonElement>(null);
	const friends = useQuery(api.friends.overview, {});
	const recent = useQuery(api.friends.recentPlayers, {});
	const invite = useMutation(api.friends.invite);
	// What each invite answered: sent, or already in the room.
	const [sent, setSent] = useState<Map<string, "sent" | "inRoom">>(new Map());
	const [busy, setBusy] = useState<string | null>(null);
	const [error, setError] = useState("");

	async function send(target: Target) {
		setBusy(target.key);
		setError("");
		try {
			const answer = await invite(
				"playerId" in target
					? { sessionId, playerId: target.playerId }
					: { sessionId, seatId: target.seatId },
			);
			setSent((current) => new Map(current).set(target.key, answer));
		} catch (caught) {
			setError(errorMessage(caught, copy.failed));
		} finally {
			setBusy(null);
		}
	}

	const friendRows = (friends?.friends ?? []).map((friend) => {
		const target: Target = {
			key: `p:${friend.playerId}`,
			playerId: friend.playerId,
		};
		return { ...friend, target };
	});
	// Friends are listed once, above.
	const recentRows = (recent ?? [])
		.filter((player) => !player.friend)
		.map((player) => {
			const target: Target = {
				key: `s:${player.seatId}`,
				seatId: player.seatId,
			};
			return { ...player, target };
		});
	const loading = friends === undefined || recent === undefined;

	const list = (
		title: string,
		rows: {
			name: string;
			avatar: (typeof friendRows)[number]["avatar"];
			hue: (typeof friendRows)[number]["hue"];
			target: Target;
		}[],
	) =>
		rows.length === 0 ? null : (
			<section className="mt-4">
				<h3 className="club-panel-heading mb-2">{title}</h3>
				<ul className="space-y-2">
					{rows.map((row) => {
						const done = sent.get(row.target.key);
						return (
							<li key={row.target.key} className="flex items-center gap-3">
								<Avatar
									name={row.name}
									avatar={row.avatar}
									hue={row.hue}
									size={40}
								/>
								<span className="min-w-0 flex-1 truncate font-bold text-[var(--club-text)]">
									{row.name}
								</span>
								<button
									type="button"
									disabled={done !== undefined || busy !== null}
									onClick={() => void send(row.target)}
									className="min-h-11 shrink-0 rounded-full bg-[var(--club-cyan)] px-4 text-sm font-extrabold text-[var(--club-on-accent)] disabled:opacity-45"
								>
									{done ? copy.invite[done] : copy.invite.send}
								</button>
							</li>
						);
					})}
				</ul>
			</section>
		);

	return (
		<Sheet labelledBy={`${id}-title`} onClose={onClose} initialFocus={close}>
			<div className="flex items-center justify-between gap-3">
				<h2
					id={`${id}-title`}
					className="club-title text-lg font-bold text-[var(--club-text)]"
				>
					{copy.invite.title}
				</h2>
				<button
					ref={close}
					type="button"
					onClick={onClose}
					className="min-h-11 rounded-full px-3 font-bold text-[var(--club-muted)] hover:text-[var(--club-text)]"
				>
					{copy.invite.close}
				</button>
			</div>
			<div className="mt-3">
				<ErrorNotice message={error} />
			</div>
			{loading ? null : friendRows.length + recentRows.length === 0 ? (
				<p className="mt-4 text-[var(--club-muted)]">{copy.invite.none}</p>
			) : (
				<>
					{list(copy.invite.friends, friendRows)}
					{list(copy.invite.recent, recentRows)}
				</>
			)}
		</Sheet>
	);
}
