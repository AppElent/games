/**
 * A Hitster room from this phone's seat: the live bundle (which hides the
 * mystery card and other players' answers until the reveal) and the room's
 * mutations, each reporting failure through one `error` value (the last caught error).
 */
import { useMutation } from "convex/react";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { useHeartbeat } from "../../sessions/room/use-heartbeat";
import { useRoomClosed } from "../../sessions/room/use-room-closed";
import { useSeatedSession } from "../../sessions/use-seated-session";

export type Answer = {
	dropIndex: number;
	artistGuess?: string;
	titleGuess?: string;
	yearGuess?: number;
};

export function useHitsterRoom(sessionId: string) {
	const { id, seat, own, run, busy, error } = useSeatedSession(sessionId);
	const bundle = useQuery(api.hitster.getBundle, {
		sessionId: id,
		participantId: seat?.participantId,
		guestId: seat?.guestId,
	});
	const closed = useRoomClosed(
		sessionId,
		bundle && {
			status: bundle.session.status,
			participants: bundle.participants,
		},
		seat?.participantId,
	);
	// A closed room is no seat to keep warm.
	useHeartbeat(closed ? undefined : own);
	const startMutation = useMutation(api.hitster.start);
	const guessMutation = useMutation(api.hitster.submitGuess);
	const stealMutation = useMutation(api.hitster.submitSteal);
	const revealMutation = useMutation(api.hitster.reveal);
	const nextMutation = useMutation(api.hitster.nextRound);
	const playAgainMutation = useMutation(api.hitster.playAgain);
	const previewMutation = useMutation(api.hitster.previewGap);

	return {
		seat,
		closed,
		loading: bundle === undefined,
		bundle: bundle ?? null,
		busy,
		error,
		start: () => run((seat) => startMutation(seat)),
		reveal: () => run((seat) => revealMutation(seat)),
		nextRound: () => run((seat) => nextMutation(seat)),
		playAgain: () => run((seat) => playAgainMutation(seat)),
		guess: (answer: Answer) =>
			run((seat) => guessMutation({ ...seat, ...answer })),
		steal: (answer: Answer) =>
			run((seat) => stealMutation({ ...seat, ...answer })),
		/**
		 * Shares the gap being considered with spectators. Best effort: a lost
		 * or late preview only means they see it a moment later, so it neither
		 * blocks the form nor reports an error.
		 */
		preview: (turnStartedAt: number | undefined, dropIndex: number) => {
			if (!seat || turnStartedAt === undefined) return;
			previewMutation({ ...seat, turnStartedAt, dropIndex }).catch(() => {});
		},
	};
}

export type HitsterRoom = ReturnType<typeof useHitsterRoom>;
