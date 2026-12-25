/**
 * Whether this signed-out phone may host the game now (APP-1285). At the
 * hourly cap it turns back to `open` on time, by the phone's own clock.
 */
import { type GameType, guestsCanHost } from "@arcadeclub/core/games";
import {
	type GuestHosting,
	guestHostingState,
	msUntilGuestHostingOpens,
} from "@arcadeclub/core/guest-hosting";
import { useEffect, useState } from "react";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";

export function useGuestHosting(
	gameType: GameType,
	signedIn: boolean,
): GuestHosting {
	const allowed = guestsCanHost(gameType) && !signedIn;
	const hosting = useQuery(api.guestRooms.hosting, allowed ? {} : "skip");
	const [now, setNow] = useState(() => Date.now());
	const wait = msUntilGuestHostingOpens(hosting, now);
	useEffect(() => {
		if (wait === null) return;
		const timer = setTimeout(() => setNow(Date.now()), wait);
		return () => clearTimeout(timer);
	}, [wait]);
	return guestHostingState(allowed, hosting, now);
}
