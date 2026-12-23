import { HEARTBEAT_MS } from "@arcadeclub/core/presence";
import { useConvexConnectionState, useMutation } from "convex/react";
import { useEffect, useRef } from "react";
import { serverClock } from "#/lib/games/use-presence-now";
import { api } from "../../../convex/_generated/api";

/**
 * Keeps this tab's `serverClock` true while `enabled`, for a screen that shows
 * reactions without holding a seat (the TV, a watcher) and so gets no
 * heartbeat replies: it asks the server's time on opening, every
 * `HEARTBEAT_MS`, and on coming back from a hidden tab or a sleeping TV. It
 * asks only while connected, as an answer that waited offline would skew it.
 */
export function useClockSampling(enabled: boolean) {
	const online = useRef(true);
	online.current = useConvexConnectionState().isWebSocketConnected;
	const clock = useMutation(api.reactions.clock);
	useEffect(() => {
		if (!enabled) return;
		const sample = () => {
			if (!online.current) return;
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
	}, [enabled, clock]);
}
