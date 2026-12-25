import { type GameType, guestsCanHost } from "@arcadeclub/core/games";
import {
	type GuestHosting,
	guestHostingState,
} from "@arcadeclub/core/guest-hosting";
import { useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../../convex/_generated/api";

/**
 * Whether a signed-out visitor may host this game now (APP-1285). At the
 * hourly cap it turns back to `open` on time, by the visitor's own clock.
 */
export function useGuestHosting(
	gameType: GameType | undefined,
	signedIn: boolean,
): GuestHosting {
	const allowed =
		gameType !== undefined && guestsCanHost(gameType) && !signedIn;
	const hosting = useQuery(api.guestRooms.hosting, allowed ? {} : "skip");
	// Draws again when a full cap opens, measured from when the answer came.
	const [, redraw] = useState(0);
	const fullUntil = hosting?.fullUntil ?? null;
	useEffect(() => {
		if (fullUntil === null) return;
		const wait = fullUntil - Date.now();
		if (wait <= 0) return;
		// One more millisecond, so a timer that fires early never finds it full.
		const timer = setTimeout(() => redraw((n) => n + 1), wait + 1);
		return () => clearTimeout(timer);
	}, [fullUntil]);
	return guestHostingState(allowed, hosting, Date.now());
}
