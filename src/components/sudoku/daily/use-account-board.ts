import { useCallback } from "react";
import { useLocalDailies } from "#/lib/games/sudoku-daily-local";
import { useAccountId } from "#/lib/games/use-host-session";

/**
 * The signed-in account's own board for a daily this browser's guest had open:
 * only a solve there counts. Undefined for any other session, and for anyone
 * but that account, who cannot read it.
 */
export function useAccountBoard() {
	const accountId = useAccountId();
	const { boards } = useLocalDailies();
	return useCallback(
		(sessionId: string) => {
			const board = boards[sessionId];
			return board && board.userId === accountId ? board.sessionId : undefined;
		},
		[accountId, boards],
	);
}
