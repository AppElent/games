import { hitsterSecondsLeft } from "@arcadeclub/core/hitster";
import { useEffect, useState } from "react";
import { serverClock } from "../../sessions/room/use-presence-now";

/**
 * Seconds left on the turn timer, or null when the round is untimed. Read on
 * the server clock, like the countdown cue, so the two always agree.
 */
export function useCountdown(
	seconds: number | undefined,
	startedAt: number | undefined,
	running: boolean,
) {
	const active = Boolean(running && seconds && startedAt);
	const [now, setNow] = useState(() => serverClock.now());
	useEffect(() => {
		if (!active) return;
		setNow(serverClock.now());
		const interval = setInterval(() => setNow(serverClock.now()), 1000);
		return () => clearInterval(interval);
	}, [active]);
	if (!active || !seconds || !startedAt) return null;
	return hitsterSecondsLeft(seconds, startedAt, now);
}
