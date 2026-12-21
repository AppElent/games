import { createFileRoute } from "@tanstack/react-router";
import { DailyCompletionPage } from "#/components/sudoku/daily/DailyCompletionPage";
import { pageHead } from "#/lib/page-title";

export const Route = createFileRoute("/sudoku/daily/$date")({
	component: DailyResult,
	staticData: { fullscreen: true },
	head: ({ matches }) =>
		pageHead(matches, (m) => m.common.pageTitles.dailySudoku),
});

function DailyResult() {
	const { date } = Route.useParams();
	return <DailyCompletionPage date={date} />;
}
