import { useEffect, useState } from "react";

/**
 * The current time in ms, refreshed every `intervalMs` while `enabled`. Starts
 * at the mount time and stops ticking (keeping its last value) when disabled.
 * Pass `read` to tick another clock, such as `serverClock.now` for a deadline
 * the server set.
 */
export function useNow(
	intervalMs: number,
	enabled = true,
	read: () => number = Date.now,
): number {
	const [now, setNow] = useState(read);
	useEffect(() => {
		if (!enabled) {
			return;
		}
		setNow(read());
		const timer = window.setInterval(() => setNow(read()), intervalMs);
		return () => window.clearInterval(timer);
	}, [intervalMs, enabled, read]);
	return now;
}
