import { SCREEN_HEARTBEAT_MS } from "@arcadeclub/core/sound";
import { useMutation } from "convex/react";
import { useEffect } from "react";
import type { SoundPlace } from "#/lib/sound";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";

/** The TV plays the room-wide sounds; the phones leave them to it. */
export const ON_TV: SoundPlace = { onTv: true, tvOpen: true };

/**
 * Tells the room this TV screen is open, so its phones leave the room-wide
 * sounds to the TV (APP-1237). A missed beat only means the phones play them.
 */
export function useScreenHeartbeat(sessionId: Id<"gameSessions"> | undefined) {
	const screenSeen = useMutation(api.sessions.screenSeen);
	useEffect(() => {
		if (!sessionId) return;
		const beat = () => {
			screenSeen({ sessionId }).catch(() => {});
		};
		beat();
		const timer = window.setInterval(beat, SCREEN_HEARTBEAT_MS);
		return () => window.clearInterval(timer);
	}, [sessionId, screenSeen]);
}
