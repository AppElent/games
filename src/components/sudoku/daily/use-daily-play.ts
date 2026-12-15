import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import {
	solveLocalDaily,
	useLocalDailies,
} from "#/lib/games/sudoku-daily-local";
import type { DailyPlay } from "./use-daily-counts";

/**
 * What makes an open puzzle a daily: `accountDate` from the server, or the
 * guest day in this browser that names the session. Undefined for any other
 * puzzle, a replay of a daily included. Its solve leads to the result page.
 * A guest's board that moved to an account stays a daily here: a tab that was
 * open does not know of the sign-in, and its solve goes with the next move.
 */
export function useDailyPlay(
	sessionId: string,
	accountDate: string | null,
): DailyPlay | undefined {
	const navigate = useNavigate();
	const { days, boards } = useLocalDailies();
	const guestDate =
		Object.keys(days).find((date) => days[date]?.saveId === sessionId) ??
		boards[sessionId]?.date ??
		null;
	const date = accountDate ?? guestDate;
	return useMemo(() => {
		if (!date) return undefined;
		const showResult = () =>
			// Back from the result goes to the Sudoku page, not a solved board.
			navigate({
				to: "/sudoku/daily/$date",
				params: { date },
				replace: true,
			});
		return {
			date,
			onSolved: ({ seconds, solvedOn, mistakes, hints }, recorded) => {
				if (accountDate) {
					// The result is the account's, so it waits for the server. The
					// solved board stays when that fails.
					recorded.then(showResult, () => {});
					return;
				}
				solveLocalDaily({
					date,
					solvedAt: Date.now(),
					seconds,
					mistakes,
					hints,
					counted: solvedOn === date,
				});
				showResult();
			},
		};
	}, [date, accountDate, navigate]);
}
