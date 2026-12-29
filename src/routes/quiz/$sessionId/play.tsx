import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { FullscreenGamePage } from "#/components/games/FullscreenGamePage";
import {
	pageShell,
	SessionBundleRoute,
} from "#/components/games/SessionBundleRoute";
import { QuizPlayerView } from "#/components/quiz/QuizPlayerView";
import { parseSeatSearch, useSeat } from "#/lib/games/seat";
import { useMessages } from "#/lib/i18n";
import { pageHead } from "#/lib/page-title";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";

export const Route = createFileRoute("/quiz/$sessionId/play")({
	validateSearch: parseSeatSearch,
	component: QuizPlayerPage,
	staticData: { fullscreen: true },
	head: ({ matches }) => pageHead(matches, (m) => m.catalog["live-quiz"].title),
});

/**
 * The seat comes from the join link, else the signed-in account's own
 * (`useSeat`), never a seat this tab remembers: without one the page asks to
 * join.
 */
function QuizPlayerPage() {
	const messages = useMessages();
	const title = messages.catalog["live-quiz"].title;
	const { sessionId } = Route.useParams();
	const seat = useSeat(sessionId, Route.useSearch().participantId, {
		linkOnly: true,
	});
	const bundle = useQuery(api.quiz.getBundle, {
		sessionId: sessionId as Id<"gameSessions">,
	});
	return (
		<SessionBundleRoute
			bundle={bundle}
			title={title}
			shell={pageShell(title)}
			loading={messages.games.quiz.status.loading}
			notFound={messages.games.quiz.status.notFound}
		>
			{(loaded) => (
				<FullscreenGamePage
					title={title}
					className="flex min-h-[70vh] items-center justify-center"
				>
					<QuizPlayerView
						bundle={loaded}
						participantId={seat.participantId ?? ""}
						refused={seat.refused}
					/>
				</FullscreenGamePage>
			)}
		</SessionBundleRoute>
	);
}
