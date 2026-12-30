import { HEARTBEAT_MS } from "@arcadeclub/core/presence";
import {
	useConvexAuth,
	useConvexConnectionState,
	useMutation,
} from "convex/react";
import { useEffect } from "react";
import { getOrCreateGuestIdentity } from "#/lib/games/sessions";
import { serverClock } from "#/lib/games/use-presence-now";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

/**
 * Tells the others this tab's player is still here while the screen is open
 * and shown. A hidden tab sends nothing (a timer that still fires there is
 * skipped), so a player with the room in a background tab counts as away, as
 * on the phone: their phone gets the room-join and turn pushes, and others may
 * hand their seat to autopilot. Offline it sends nothing either: a queued beat
 * would land late and say they were there. It beats again the moment the tab is
 * shown or the connection is back.
 */
export function useHeartbeat(
	/** The seat this tab holds; nothing is sent without one. */
	participantId: Id<"sessionParticipants"> | undefined,
) {
	const online = useConvexConnectionState().isWebSocketConnected;
	const heartbeat = useMutation(api.sessions.heartbeat);
	// Until sign-in is settled, an account's seat does not know its owner.
	const { isLoading } = useConvexAuth();
	useEffect(() => {
		if (!participantId || isLoading || !online) return;
		const { id: guestId } = getOrCreateGuestIdentity();
		const beat = () => {
			if (document.visibilityState === "hidden") return;
			const sentAt = Date.now();
			void heartbeat({ participantId, guestId })
				.then(({ serverNow }) => {
					serverClock.sample(sentAt, serverNow, Date.now());
				})
				.catch(() => {});
		};
		beat();
		const timer = window.setInterval(beat, HEARTBEAT_MS);
		document.addEventListener("visibilitychange", beat);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", beat);
		};
	}, [participantId, isLoading, online, heartbeat]);
}
