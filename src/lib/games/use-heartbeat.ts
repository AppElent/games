import { HEARTBEAT_MS } from "@arcadeclub/core/presence";
import { useConvexAuth, useMutation } from "convex/react";
import { useEffect } from "react";
import { getOrCreateGuestIdentity } from "#/lib/games/sessions";
import { serverClock } from "#/lib/games/use-presence-now";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

/**
 * Tells the others this tab's player is still here while the screen is open.
 * Browsers slow a hidden tab's timers, so it also says so on coming back.
 */
export function useHeartbeat(
	/** The seat this tab holds; nothing is sent without one. */
	participantId: Id<"sessionParticipants"> | undefined,
) {
	const heartbeat = useMutation(api.sessions.heartbeat);
	// Until sign-in is settled, an account's seat does not know its owner.
	const { isLoading } = useConvexAuth();
	useEffect(() => {
		if (!participantId || isLoading) {
			return;
		}
		const { id: guestId } = getOrCreateGuestIdentity();
		const beat = () => {
			const sentAt = Date.now();
			void heartbeat({ participantId, guestId })
				.then(({ serverNow }) =>
					serverClock.sample(sentAt, serverNow, Date.now()),
				)
				.catch(() => {});
		};
		const onVisible = () => {
			if (document.visibilityState === "visible") beat();
		};
		beat();
		const timer = window.setInterval(beat, HEARTBEAT_MS);
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [participantId, isLoading, heartbeat]);
}
