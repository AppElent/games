import { createFileRoute } from "@tanstack/react-router";
import { DailyArchivePage } from "#/components/sudoku/daily/DailyArchivePage";
import { pageHead } from "#/lib/page-title";

export const Route = createFileRoute("/sudoku/daily/")({
	component: DailyArchivePage,
	staticData: { fullscreen: true },
	head: ({ matches }) =>
		pageHead(matches, (m) => m.common.pageTitles.dailySudoku),
});
