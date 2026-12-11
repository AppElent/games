import { useCallback, useState } from "react";
import type { Id } from "../../../convex/_generated/dataModel";
import { BinaryGame } from "./BinaryGame";
import type { DailyPlay } from "./daily/use-daily-counts";
import { SudokuGame } from "./SudokuGame";
import type { PuzzleMove, PuzzleStateDoc } from "./useSoloPuzzleSession";

type SoloPuzzleProps = {
	sessionId: Id<"gameSessions">;
	title: string;
	/** The stored puzzle, kept live by the caller's subscription. */
	state: PuzzleStateDoc;
	/** Set on a daily: its date, and what its solve leads to. */
	daily?: DailyPlay;
	/** Set once an account's board took over from this guest's daily. */
	move?: PuzzleMove;
};

/**
 * The board for a stored puzzle. A board keeps its own state from when it
 * mounted; once the server refuses its save because another device saved a
 * newer one, it starts again from the stored puzzle. Convex settles a
 * mutation only after the subscriptions show its result, so `state` is the
 * newer board by then.
 */
export function SoloPuzzle({
	sessionId,
	title,
	state,
	daily,
	move,
}: SoloPuzzleProps) {
	const [reloads, setReloads] = useState(0);
	const reload = useCallback(() => setReloads((count) => count + 1), []);
	const props = { sessionId, title, state, onStale: reload };
	// Only binary draws its own grid. A daily is always classic.
	return state.variant === "binary" ? (
		<BinaryGame key={reloads} {...props} />
	) : (
		<SudokuGame key={reloads} {...props} daily={daily} move={move} />
	);
}
