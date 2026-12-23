import { HEARTBEAT_MS } from "@arcadeclub/core/presence";
import { useMutation } from "convex/react";
import { useEffect } from "react";
import { serverClock } from "#/lib/games/use-presence-now";
import { api } from "../../../../convex/_generated/api";

/**
 * Keeps this tab's `serverClock` true while it shows the TV screen, which
 * holds no seat and so gets no heartbeat replies: it asks the server's time on
 * opening, every `HEARTBEAT_MS`, and on coming back from a hidden tab or a
 * sleeping TV. Reactions are aged by this clock.
 */
export function useTvServerClock() {
	const clock = useMutation(api.reactions.clock);
	useEffect(() => {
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
	}, [clock]);
}
