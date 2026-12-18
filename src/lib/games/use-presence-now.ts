import { createServerClock, PRESENCE_TICK_MS } from "@arcadeclub/core/presence";
import { useConvexConnectionState } from "convex/react";
import { useEffect, useState } from "react";

/** This app's guess at the server's time, learned from heartbeat replies. */
export const serverClock = createServerClock();

/**
 * The server's time (`serverClock`), refreshed often enough to notice a player
 * going silent. It stands still while this tab is offline, and for the first
 * tick after it slept: the others only look silent then because their
 * heartbeats did not get here. Only
 * for screens that already show a session, like `useReconnecting`.
 */
export function usePresenceNow() {
	const online = useConvexConnectionState().isWebSocketConnected;
	const [now, setNow] = useState(() => serverClock.now());
	useEffect(() => {
		if (!online) {
			return;
		}
		let ticked = Date.now();
		const timer = window.setInterval(() => {
			const time = Date.now();
			const slept = time - ticked > 2 * PRESENCE_TICK_MS;
			ticked = time;
			if (!slept) setNow(serverClock.now());
		}, PRESENCE_TICK_MS);
		return () => window.clearInterval(timer);
	}, [online]);
	useEffect(() => serverClock.subscribe(() => setNow(serverClock.now())), []);
	return now;
}
