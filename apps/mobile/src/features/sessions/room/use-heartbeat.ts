/**
 * Tells the others this phone's player is still here, while the screen is
 * open. The phone sends nothing in the background (a timer that still fires
 * there is skipped: a host's beat would say they saw who joined their room),
 * so it says so again the moment the app is back in front.
 */
import { HEARTBEAT_MS } from "@arcadeclub/core/presence";
import {
	useConvexAuth,
	useConvexConnectionState,
	useMutation,
} from "convex/react";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { api, type Id } from "../../../convex/api";
import { readGuestIdentity } from "../../players/identity/use-player-identity";
import { serverClock } from "./use-presence-now";

export function useHeartbeat(
	/** The seat this phone holds; nothing is sent without one. */
	participantId: Id<"sessionParticipants"> | null | undefined,
) {
	const connected = useRef(true);
	connected.current = useConvexConnectionState().isWebSocketConnected;
	const heartbeat = useMutation(api.sessions.heartbeat);
	// Until sign-in is settled, an account's seat does not know its owner.
	const { isLoading } = useConvexAuth();
	useEffect(() => {
		if (!participantId || isLoading) return;
		const { id: guestId } = readGuestIdentity();
		const beat = () => {
			const state = AppState.currentState;
			if (state === "background" || state === "inactive") return;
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
		beat();
		const timer = setInterval(beat, HEARTBEAT_MS);
		const resumed = AppState.addEventListener("change", (state) => {
			if (state === "active") beat();
		});
		return () => {
			clearInterval(timer);
			resumed.remove();
		};
	}, [participantId, isLoading, heartbeat]);
}
