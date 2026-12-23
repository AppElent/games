import { HEARTBEAT_MS } from "@arcadeclub/core/presence";
import { useConvexConnectionState, useMutation } from "convex/react";
import { useEffect } from "react";
import { serverClock } from "#/lib/games/use-presence-now";
import { api } from "../../../convex/_generated/api";

/**
 * Keeps this tab's `serverClock` true while `enabled`, for a screen that shows
 * reactions (the TV, a room). It does not lean on heartbeats, which a watcher
 * or a seat this tab only remembers never gets answered: it asks the server's time on opening, every
 * `HEARTBEAT_MS`, and on coming back from a hidden tab or a sleeping TV. It
 * asks only while connected, as an answer that waited offline would skew it.
 */
export function useClockSampling(enabled: boolean) {
	const online = useConvexConnectionState().isWebSocketConnected;
	const clock = useMutation(api.reactions.clock);
	useEffect(() => {
		// Offline it waits, and asks again the moment the connection is back.
		if (!enabled || !online) return;
		const sample = () => {
			const sentAt = Date.now();
			void clock({})
				.then((serverNow) => serverClock.sample(sentAt, serverNow, Date.now()))
				.catch(() => {});
		};
		const onVisible = () => {
			if (document.visibilityState === "visible") sample();
		};
		sample();
		const timer = window.setInterval(sample, HEARTBEAT_MS);
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [enabled, online, clock]);
}
