import { createFileRoute } from "@tanstack/react-router";
import { SudokuNewPage } from "#/components/sudoku/SudokuNewPage";
import { pageHead } from "#/lib/page-title";

export const Route = createFileRoute("/sudoku/new")({
	component: SudokuNewPage,
	staticData: { fullscreen: true },
	head: ({ matches }) => pageHead(matches, (m) => m.catalog.sudoku.title),
});
