import { useConvexAuth } from "convex/react";
import { useSeat } from "#/lib/games/seat";
import { useGuestId } from "#/lib/games/sessions";
import { useGameAction } from "#/lib/games/use-game-action";
import type { Id } from "../../../convex/_generated/dataModel";

/**
 * The arguments every seated player's call starts with: the seat, and the
 * guest id that proves a guest's seat is theirs.
 */
export type SeatArgs = {
	sessionId: Id<"gameSessions">;
	participantId: Id<"sessionParticipants">;
	guestId: string;
};

/**
 * This tab's seat in a session and the error slot its actions share. `seat`
 * is what a call acting for it sends; `seatAction` sends a mutation as that
 * seat. Both are undefined while the tab holds none, or while Convex has yet
 * to learn who is signed in (an account-held seat would be refused), so a
 * screen can hide or skip the action. `refused` is `useSeat`'s: the server
 * says the held seat is not the caller's.
 */
export function useSeatAction(sessionId: Id<"gameSessions">) {
	const { participantId, refused } = useSeat(sessionId);
	const guestId = useGuestId();
	const { isLoading: authLoading } = useConvexAuth();
	const { error, run } = useGameAction();
	const seat: SeatArgs | undefined =
		participantId && guestId && !authLoading
			? { sessionId, participantId, guestId }
			: undefined;

	function seatAction(
		send: (seat: SeatArgs) => Promise<unknown>,
		fallback: string,
	) {
		if (!seat) {
			return undefined;
		}
		return () => run(() => send(seat), fallback);
	}

	return { participantId, refused, seat, seatAction, error, run };
}
