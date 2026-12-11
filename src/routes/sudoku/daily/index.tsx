import { createFileRoute } from "@tanstack/react-router";
import { DailyArchivePage } from "#/components/sudoku/daily/DailyArchivePage";

export const Route = createFileRoute("/sudoku/daily/")({
	component: DailyArchivePage,
	staticData: { fullscreen: true },
});
