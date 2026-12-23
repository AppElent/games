/**
 * Moves what this phone played as a guest to the account that signs in: its
 * online seats (finished games and rooms) and its avatar. Puzzles saved on
 * the phone go up through the Sudoku sync. Once per sign-in; a run
 * that stops halfway picks up next time, as a claimed seat is no longer the
 * guest's. Mounted once, at the root.
 */
import { useAuth } from "@clerk/expo";
import { useConvex } from "convex/react";
import { useEffect } from "react";
import { api } from "../../../convex/api";
import { reportError } from "../../../observability/report";
import { readGuestIdentity } from "../../players/identity/use-player-identity";
import { useBackendAuthReady } from "../../sessions/use-backend-auth-ready";

/** The accounts this run already claimed the phone's guest for. */
const claimed = new Set<string>();

export function useGuestClaim() {
	const convex = useConvex();
	const { userId } = useAuth();
	const { ready } = useBackendAuthReady();

	useEffect(() => {
		// Signing out ends the run's claims: whatever the phone plays as a
		// guest next goes to the account that signs in after it, the same too.
		if (!userId) claimed.clear();
		if (!ready || !userId || claimed.has(userId)) return;
		claimed.add(userId);
		const guestId = readGuestIdentity().id;
		void (async () => {
			let cursor: string | null = null;
			try {
				for (;;) {
					const page: { done: boolean; cursor: string | null } =
						await convex.mutation(api.profile.claimGuest, {
							expectedSubject: userId,
							guestId,
							cursor,
						});
					if (page.done) return;
					cursor = page.cursor;
				}
			} catch (error) {
				claimed.delete(userId);
				reportError(error);
			}
		})();
	}, [convex, ready, userId]);
}
