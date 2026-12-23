/**
 * Keeps this phone's `serverClock` true while `enabled`, for a room that shows
 * reactions without a seat (a watcher) and so gets no heartbeat replies: it
 * asks the server's time on opening, every `HEARTBEAT_MS`, and the moment the
 * app is back in front. It asks only while connected, as an answer that
 * waited offline would skew it.
 */
import { HEARTBEAT_MS } from "@arcadeclub/core/presence";
import { useConvexConnectionState, useMutation } from "convex/react";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { api } from "../../../convex/api";
import { serverClock } from "./use-presence-now";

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
		sample();
		const timer = setInterval(sample, HEARTBEAT_MS);
		const resumed = AppState.addEventListener("change", (state) => {
			if (state === "active") sample();
		});
		return () => {
			clearInterval(timer);
			resumed.remove();
		};
	}, [enabled, clock]);
}
