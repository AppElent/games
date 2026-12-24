import { useUser } from "@clerk/react";
import { useConvex, useConvexAuth } from "convex/react";
import { useEffect } from "react";
import { getOrCreateGuestIdentity } from "#/lib/games/sessions";
import { localDailyBoards } from "#/lib/games/sudoku-daily-local";
import { api } from "../../../convex/_generated/api";

/** The accounts this page load already claimed this browser's guest for. */
const claimed = new Set<string>();

/**
 * Moves what this browser played as a guest to the account that signs in:
 * its seats (finished games and Sudoku saves) and its avatar; the daily boards
 * this browser holds stay for the daily's own move. Once per sign-in;
 * a page that closes halfway picks up next time,
 * as a claimed seat is no longer the guest's.
 */
export function GuestClaim() {
	const convex = useConvex();
	const { isAuthenticated } = useConvexAuth();
	const userId = useUser().user?.id;

	useEffect(() => {
		// Signing out ends the page's claims: whatever the browser plays as a
		// guest next goes to the account that signs in after it, the same too.
		if (!userId) claimed.clear();
		if (!isAuthenticated || !userId || claimed.has(userId)) return;
		claimed.add(userId);
		const guestId = getOrCreateGuestIdentity().id;
		void (async () => {
			let cursor: string | null = null;
			try {
				for (;;) {
					const page: { done: boolean; cursor: string | null } =
						await convex.mutation(api.profile.claimGuest, {
							expectedSubject: userId,
							guestId,
							cursor,
							...(cursor === null && { dailies: localDailyBoards() }),
						});
					if (page.done) return;
					cursor = page.cursor;
				}
			} catch {
				// The Convex client reports the failure; the next page load
				// tries again.
				claimed.delete(userId);
			}
		})();
	}, [convex, isAuthenticated, userId]);

	return null;
}
