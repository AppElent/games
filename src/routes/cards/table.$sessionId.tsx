import { createFileRoute } from "@tanstack/react-router";
import { CardTableScreen } from "#/components/cards/CardTableScreen";
import { pageHead } from "#/lib/page-title";
import type { Id } from "../../../convex/_generated/dataModel";

export const Route = createFileRoute("/cards/table/$sessionId")({
	component: CardTablePage,
	staticData: { fullscreen: true },
	head: ({ matches }) =>
		pageHead(matches, (m) => m.catalog["card-games"].title),
});

function CardTablePage() {
	const { sessionId } = Route.useParams();
	return <CardTableScreen sessionId={sessionId as Id<"gameSessions">} />;
}
