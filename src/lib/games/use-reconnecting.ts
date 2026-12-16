import { useConvexConnectionState } from "convex/react";
import { useEffect, useState } from "react";

/** A blip shorter than this passes unseen. */
const GRACE_MS = 1_000;

/**
 * Whether the connection to the game server has been down for a moment. Only
 * for screens that already show a session: the server render has none.
 */
export function useReconnecting() {
	const down = !useConvexConnectionState().isWebSocketConnected;
	const [shown, setShown] = useState(false);
	useEffect(() => {
		if (!down) {
			return;
		}
		const timer = window.setTimeout(() => setShown(true), GRACE_MS);
		return () => {
			window.clearTimeout(timer);
			setShown(false);
		};
	}, [down]);
	return down && shown;
}
