/** "4:07" or "1:02:09": the elapsed play time a puzzle shows and stores. */
export function formatElapsed(totalSeconds: number) {
	const seconds = Math.max(0, Math.floor(totalSeconds));
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	const rest = String(seconds % 60).padStart(2, "0");
	return hours > 0
		? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
		: `${minutes}:${rest}`;
}

/**
 * The most running time `playedSeconds` folds into a stored clock. An open
 * board moves `lastResumedAt` at least once a minute, so a longer gap is a tab
 * that was closed or an app that was killed, not play. The bound only has to
 * cover a board that plays on without saving.
 */
export const MAX_FOLDED_RUNNING_SECONDS = 5 * 60;

/** The play time on a stored puzzle's clock at `now`, running time included. */
export function playedSeconds(
	clock: { status: string; elapsedSeconds: number; lastResumedAt?: number },
	now: number,
) {
	if (clock.status !== "active" || !clock.lastResumedAt) {
		return clock.elapsedSeconds;
	}
	const running = Math.round((now - clock.lastResumedAt) / 1000);
	return (
		clock.elapsedSeconds +
		Math.min(MAX_FOLDED_RUNNING_SECONDS, Math.max(0, running))
	);
}
