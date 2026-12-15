import { createFileRoute } from "@tanstack/react-router";
import { DailyCompletionPage } from "#/components/sudoku/daily/DailyCompletionPage";

export const Route = createFileRoute("/sudoku/daily/$date")({
	component: DailyResult,
	staticData: { fullscreen: true },
});

function DailyResult() {
	const { date } = Route.useParams();
	return <DailyCompletionPage date={date} />;
}
