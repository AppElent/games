/**
 * Keeps this phone's `serverClock` true while `enabled`, for a room that shows
 * reactions. It does not lean on heartbeats, which a watcher or a seat this
 * phone only remembers never gets answered: it
 * asks the server's time on opening, every `HEARTBEAT_MS`, and the moment the
 * app is back in front. It asks only while connected, as an answer that
 * waited offline would skew it.
 */
import { HEARTBEAT_MS } from "@arcadeclub/core/presence";
import { useConvexConnectionState, useMutation } from "convex/react";
import { useEffect } from "react";
import { AppState } from "react-native";
import { api } from "../../../convex/api";
import { serverClock } from "./use-presence-now";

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
		sample();
		const timer = setInterval(sample, HEARTBEAT_MS);
		const resumed = AppState.addEventListener("change", (state) => {
			if (state === "active") sample();
		});
		return () => {
			clearInterval(timer);
			resumed.remove();
		};
	}, [enabled, online, clock]);
}
