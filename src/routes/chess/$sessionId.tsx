import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { ChessMatch } from "#/components/chess/ChessMatch";
import {
	boardShell,
	SessionBundleRoute,
} from "#/components/games/SessionBundleRoute";
import { sessionInviteUrl } from "#/lib/games/invite";
import { useMessages } from "#/lib/i18n";
import { pageHead } from "#/lib/page-title";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

export const Route = createFileRoute("/chess/$sessionId")({
	component: ChessSessionPage,
	staticData: { fullscreen: true },
	head: ({ matches }) => pageHead(matches, (m) => m.catalog.chess.title),
});

function ChessSessionPage() {
	const messages = useMessages();
	const { sessionId } = Route.useParams();
	const bundle = useQuery(api.chess.getBundle, {
		sessionId: sessionId as Id<"gameSessions">,
	});
	return (
		<SessionBundleRoute
			bundle={bundle}
			title={messages.catalog.chess.title}
			shell={boardShell(messages.catalog.chess.title)}
			loading={messages.games.chess.session.loadingMatch}
			notFound={messages.games.chess.session.matchNotFound}
		>
			{(loaded) => (
				<ChessMatch
					bundle={loaded}
					shareUrl={sessionInviteUrl(loaded.session)}
				/>
			)}
		</SessionBundleRoute>
	);
}
