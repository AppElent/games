import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import {
	pageShell,
	SessionBundleRoute,
} from "#/components/games/SessionBundleRoute";
import { HitsterRoom } from "#/components/hitster/HitsterRoom";
import { useSeat } from "#/lib/games/seat";
import { useGuestId } from "#/lib/games/sessions";
import { useMessages } from "#/lib/i18n";
import { pageHead } from "#/lib/page-title";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";

export const Route = createFileRoute("/hitster/$sessionId/host")({
	component: HitsterHostPage,
	staticData: { fullscreen: true },
	head: ({ matches }) => pageHead(matches, (m) => m.catalog.hitster.title),
});

function HitsterHostPage() {
	const messages = useMessages();
	const session = messages.games.hitster.session;
	const { sessionId } = Route.useParams();
	const { participantId, refused } = useSeat(sessionId);
	const guestId = useGuestId();
	const bundle = useQuery(api.hitster.getBundle, {
		sessionId: sessionId as Id<"gameSessions">,
		participantId,
		guestId,
	});
	const shell = pageShell(messages.catalog.hitster.title, {
		loading: "text-[var(--club-muted)]",
		notFound: "text-orange-500",
	});
	return (
		<SessionBundleRoute
			bundle={bundle}
			title={messages.catalog.hitster.title}
			shell={shell}
			loading={session.loadingRoom}
			notFound={session.roomNotFound}
		>
			{(loaded) =>
				participantId ? (
					<HitsterRoom
						bundle={loaded}
						participantId={participantId}
						refused={refused}
					/>
				) : (
					shell(session.hostSessionExpired, "notFound")
				)
			}
		</SessionBundleRoute>
	);
}
