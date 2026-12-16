import { Link } from "@tanstack/react-router";
import { FullscreenGamePage } from "#/components/games/FullscreenGamePage";
import { useMessages } from "#/lib/i18n";

/** What a player sees instead of the room once the host has removed them. */
export function RemovedPage({ title }: { title: string }) {
	const { session, gameShell } = useMessages().common;
	return (
		<FullscreenGamePage title={title} menu={null}>
			<div className="flex flex-col items-center gap-3 pt-10 text-center">
				<h1 className="club-title text-2xl font-bold text-[var(--club-text)]">
					{session.removedTitle}
				</h1>
				<p className="text-[var(--club-muted)]">{session.removedBody}</p>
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
