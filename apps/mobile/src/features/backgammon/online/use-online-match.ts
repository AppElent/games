/**
 * An online backgammon match as seen from this phone's seat.
 *
 * The server holds the game; this hook turns its bundle into the engine's
 * turn state and wraps the turn mutations. A combined move is sent one die
 * at a time (the server validates single steps), and the turn ends by
 * itself when every die is spent and auto end-turn is on.
 */
import {
	applyBackgammonPlan,
	BACKGAMMON_COLORS,
	type BackgammonMovePlan,
	type BackgammonTurnState,
	shouldAutoEndTurn,
	toTurnState,
} from "@arcadeclub/core/backgammon";
import { withCubeClient } from "@arcadeclub/core/backgammon-cube";
import { duelTurn, seatOf } from "@arcadeclub/core/duel";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useCallback, useMemo } from "react";
import { api, type Id } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { useHeartbeat } from "../../sessions/room/use-heartbeat";
import { useRoomClosed } from "../../sessions/room/use-room-closed";
import { useSeatedSession } from "../../sessions/use-seated-session";

type Bundle = NonNullable<FunctionReturnType<typeof api.backgammon.getBundle>>;

/** A match the server has a board for. */
export type LiveMatch = {
	bundle: Bundle;
	state: NonNullable<Bundle["state"]>;
	turn: BackgammonTurnState;
};

export function useOnlineMatch(sessionId: string) {
	const session = useSeatedSession(sessionId);
	const { seat, run } = session;
	const bundle = useQuery(api.backgammon.getBundle, { sessionId: session.id });
	const closed = useRoomClosed(
		sessionId,
		bundle && { status: bundle.session.status },
		seat?.participantId,
	);
	// A closed match is no seat to keep warm.
	useHeartbeat(closed ? undefined : session.own);
	const rollDice = withCubeClient(useMutation(api.backgammon.rollDice));
	const applyMove = withCubeClient(useMutation(api.backgammon.applyMove));
	const endTurnMutation = withCubeClient(useMutation(api.backgammon.endTurn));
	const rematchMutation = withCubeClient(useMutation(api.backgammon.rematch));
	const offerDouble = withCubeClient(useMutation(api.backgammon.offerDouble));
	const answerDouble = withCubeClient(useMutation(api.backgammon.answerDouble));

	const live = useMemo<LiveMatch | null>(() => {
		const state = bundle?.state;
		if (!bundle || !state) return null;
		return { bundle, state, turn: toTurnState(state) };
	}, [bundle]);

	const server = live?.state;
	const myColor =
		(server && seatOf(BACKGAMMON_COLORS, server, seat?.participantId)) ?? null;

	const nameOf = useCallback(
		(participant?: Id<"sessionParticipants">) =>
			bundle?.participants.find((entry) => entry._id === participant)
				?.displayName ?? null,
		[bundle?.participants],
	);

	/** Resolves false when the move was not made: the server refused it, or there is no seat. */
	const play = async (
		plan: BackgammonMovePlan,
		{ autoSwitchTurn = false } = {},
	) => {
		if (!live) return false;
		const after = applyBackgammonPlan(live.turn, plan);
		const done = await run(async (seat) => {
			for (const step of plan.steps) {
				await applyMove({ ...seat, from: step.from, to: step.to });
			}
			if (shouldAutoEndTurn(after, autoSwitchTurn)) {
				await endTurnMutation(seat);
			}
			return true;
		});
		return done === true;
	};

	return {
		closed,
		loading: bundle === undefined,
		live,
		myColor,
		isMyTurn: server
			? duelTurn(BACKGAMMON_COLORS, server, seat?.participantId).ok
			: false,
		nameOf,
		busy: session.busy,
		error: session.error,
		roll: () => run((seat) => rollDice(seat)),
		play,
		endTurn: () => run((seat) => endTurnMutation(seat)),
		rematch: () => run((seat) => rematchMutation(seat)),
		double: () => run((seat) => offerDouble(seat)),
		answerDouble: (take: boolean) => {
			const offeredAt = server?.cube?.offeredAt;
			return offeredAt === undefined
				? Promise.resolve(undefined)
				: run((seat) => answerDouble({ ...seat, take, offeredAt }));
		},
	};
}

export type OnlineMatch = ReturnType<typeof useOnlineMatch>;
