import { type GameType, guestsCanHost } from "@arcadeclub/core/games";
import {
	type GuestHosting,
	guestHostingState,
	msUntilGuestHostingOpens,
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
	const [now, setNow] = useState(() => Date.now());
	const wait = msUntilGuestHostingOpens(hosting, now);
	useEffect(() => {
		if (wait === null) return;
		const timer = setTimeout(() => setNow(Date.now()), wait);
		return () => clearTimeout(timer);
	}, [wait]);
	return guestHostingState(allowed, hosting, now);
}
