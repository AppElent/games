import { awayPlayers } from "@arcadeclub/core/presence";
import { useHeartbeat } from "#/lib/games/use-heartbeat";
import { usePresenceNow } from "#/lib/games/use-presence-now";
import type { Id } from "../../../convex/_generated/dataModel";

type ParticipantId = Id<"sessionParticipants">;

/**
 * This tab's player in a room: sends their heartbeat while they are in it, and
 * says whether the host removed them. A seat the server `refused` as not the
 * caller's (`useSeat`) sends none: the server would reject every beat.
 */
export function useRoomPresence(
	participants: readonly { _id: ParticipantId; kickedAt?: number }[],
	participantId: ParticipantId | undefined,
	{ refused = false }: { refused?: boolean } = {},
) {
	const me = participants.find((row) => row._id === participantId);
	const removed = Boolean(me?.kickedAt);
	useHeartbeat(me && !removed && !refused ? me._id : undefined);
	return { removed };
}

/** The players this viewer sees as away, looked at again as time passes. */
export function useAwayPlayers<
	P extends { _id: string; role: string; lastSeen: number; kickedAt?: number },
>(participants: readonly P[], viewerId: string | null | undefined): P[] {
	const now = usePresenceNow();
	return awayPlayers(participants, viewerId, now);
}
