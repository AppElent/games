import { Link } from "@tanstack/react-router";
import { FullscreenGamePage } from "#/components/games/FullscreenGamePage";
import { useMessages } from "#/lib/i18n";

/** Why a player can no longer be in a room: the host removed them, or called the game off. */
export type RoomClosedReason = "removed" | "cancelled";

/** What a player sees instead of the room once it is closed to them. */
export function RoomClosedPage({
	title,
	reason,
}: {
	title: string;
	reason: RoomClosedReason;
}) {
	const { session, gameShell } = useMessages().common;
	const copy =
		reason === "removed"
			? { heading: session.removedTitle, body: session.removedBody }
			: { heading: session.cancelledTitle, body: session.cancelledBody };
	return (
		<FullscreenGamePage title={title} menu={null}>
			<div className="flex flex-col items-center gap-3 pt-10 text-center">
				<h1 className="club-title text-2xl font-bold text-[var(--club-text)]">
					{copy.heading}
				</h1>
				<p className="text-[var(--club-muted)]">{copy.body}</p>
				<Link
					to="/"
					className="inline-flex min-h-11 items-center rounded-full club-btn-outline px-6 font-bold text-[var(--club-text)]"
				>
					{gameShell.returnToGames}
				</Link>
			</div>
		</FullscreenGamePage>
	);
}
