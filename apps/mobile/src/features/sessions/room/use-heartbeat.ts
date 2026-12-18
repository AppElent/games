/**
 * Tells the others this phone's player is still here, while the screen is
 * open. The phone sends nothing in the background, so it says so again the
 * moment the app is back in front.
 */
import { HEARTBEAT_MS } from "@arcadeclub/core/presence";
import { useConvexAuth, useMutation } from "convex/react";
import { useEffect } from "react";
import { AppState } from "react-native";
import { api, type Id } from "../../../convex/api";
import { readGuestIdentity } from "../../players/identity/use-player-identity";
import { serverClock } from "./use-presence-now";

export function useHeartbeat(
	/** The seat this phone holds; nothing is sent without one. */
	participantId: Id<"sessionParticipants"> | null | undefined,
) {
	const heartbeat = useMutation(api.sessions.heartbeat);
	// Until sign-in is settled, an account's seat does not know its owner.
	const { isLoading } = useConvexAuth();
	useEffect(() => {
		if (!participantId || isLoading) return;
		const { id: guestId } = readGuestIdentity();
		const beat = () => {
			const sentAt = Date.now();
			void heartbeat({ participantId, guestId })
				.then(({ serverNow }) =>
					serverClock.sample(sentAt, serverNow, Date.now()),
				)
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
