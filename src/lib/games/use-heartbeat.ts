import { HEARTBEAT_MS } from "@arcadeclub/core/presence";
import {
	useConvexAuth,
	useConvexConnectionState,
	useMutation,
} from "convex/react";
import { useEffect, useRef } from "react";
import { getOrCreateGuestIdentity } from "#/lib/games/sessions";
import { serverClock } from "#/lib/games/use-presence-now";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

/**
 * Tells the others this tab's player is still here while the screen is open
 * and shown. A hidden tab sends nothing (browsers only slow its timer), so a
 * player who has the room in a background tab counts as away, as on the phone:
 * their phone gets the room-join and turn pushes, and others may hand their
 * seat to autopilot. It beats once more on hiding, so away starts a full
 * `SEAT_SILENT_AFTER_MS` after the tab was last seen, and again on coming back.
 */
export function useHeartbeat(
	/** The seat this tab holds; nothing is sent without one. */
	participantId: Id<"sessionParticipants"> | undefined,
) {
	const connected = useRef(true);
	connected.current = useConvexConnectionState().isWebSocketConnected;
	const heartbeat = useMutation(api.sessions.heartbeat);
	// Until sign-in is settled, an account's seat does not know its owner.
	const { isLoading } = useConvexAuth();
	useEffect(() => {
		if (!participantId || isLoading) {
			return;
		}
		const { id: guestId } = getOrCreateGuestIdentity();
		const send = () => {
			const sentAt = Date.now();
			// A beat sent offline waits in a queue: its reply says nothing true
			// about the clock.
			const online = connected.current;
			void heartbeat({ participantId, guestId })
				.then(({ serverNow }) => {
					if (online) serverClock.sample(sentAt, serverNow, Date.now());
				})
				.catch(() => {});
		};
		const beat = () => {
			if (document.visibilityState !== "hidden") send();
		};
		// Fired after the change, so a hidden tab sends its last beat here.
		const onVisibility = () => send();
		beat();
		const timer = window.setInterval(beat, HEARTBEAT_MS);
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", onVisibility);
		};
	}, [participantId, isLoading, heartbeat]);
}
