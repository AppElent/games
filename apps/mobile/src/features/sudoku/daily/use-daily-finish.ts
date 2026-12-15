import type { SudokuStatus } from "@arcadeclub/core/sudoku";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { type GridSave, readSudokuSave } from "../saves/sudoku-save-store";
import { dailySolveOf, solveGuestDaily } from "./daily-store";

/**
 * Once the open daily is solved: a guest's day is recorded, and the result
 * takes the board's place. A solved board opened again stays a board. Call it
 * after the hook that writes the save, which holds the result.
 */
export function useDailyFinish(save: GridSave, status: SudokuStatus) {
	const router = useRouter();
	const finished = useRef(save.status === "completed");
	useEffect(() => {
		if (status !== "completed" || finished.current) return;
		finished.current = true;
		if (!save.daily) return;
		const stored = readSudokuSave(save.id);
		const solve = stored && dailySolveOf(stored);
		// An account's board is sent to the server, which records the day.
		if (solve && !stored.cloud) solveGuestDaily(solve);
		router.replace(`/sudoku/daily/${save.daily.date}`);
	}, [status, save, router]);
}
