import { getBackgammonWinner } from "@arcadeclub/core/backgammon";
import { hasLocalMatchMoved } from "@arcadeclub/core/backgammon-local";
import type { GameType } from "@arcadeclub/core/games";
import { useConvexAuth, useQueries, useQuery } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { useEffect, useMemo, useState } from "react";
import {
	clearLocalBackgammonGame,
	type LocalBackgammonMode,
	loadLocalBackgammonGame,
} from "#/lib/games/backgammon-local";
import { getHostPath, getSessionPath } from "#/lib/games/catalog";
import {
	hiddenContinueGames,
	hideContinueGame,
} from "#/lib/games/continue-hidden";
import { tabSeats } from "#/lib/games/seat";
import { useGuestId } from "#/lib/games/sessions";
import {
	forgetLocalSudokuSession,
	hiddenSudokuSessions,
	listLocalSudokuSessions,
} from "#/lib/games/sudoku-local";
import { storedTableSeats } from "#/lib/games/table-seat";
import { dismissWelcome, rememberFinished } from "#/lib/games/welcome";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useAccountBoard } from "../sudoku/daily/use-account-board";

/**
 * An online game the player can take off the list. Its host may call off a
 * game still in the waiting room; anyone else only hides it here.
 */
export type ContinueSeat = {
	sessionId: Id<"gameSessions">;
	participantId: Id<"sessionParticipants">;
	cancellable: boolean;
};

/**
 * What the remove button on a Continue card does: an online game is hidden
 * here (or called off by its host), a puzzle leaves this browser's puzzle
 * list, and a backgammon save on this device is deleted.
 */
export type Removal =
	| { kind: "online"; seat: ContinueSeat }
	| { kind: "puzzle"; sessionId: string }
	| { kind: "saved"; mode: LocalBackgammonMode };

type Item = {
	id: GameType;
	href: string;
	detail?: string;
	time: number;
	removal?: Removal;
};
type Bundle = FunctionReturnType<typeof api.sessions.getBundle>;
type Session = NonNullable<Bundle>["session"];
type HomeSession = Pick<
	Session,
	"_id" | "_creationTime" | "gameType" | "status" | "title"
> &
	Partial<Pick<Session, "hostParticipantId">>;

function localGames() {
	const matches: Item[] = [];
	for (const mode of ["computer", "local"] as const) {
		const match = loadLocalBackgammonGame(mode);
		if (
			match &&
			hasLocalMatchMoved(match) &&
			!getBackgammonWinner(match.state.off)
		)
			matches.push({
				id: "backgammon",
				href: `/backgammon/${mode}`,
				time: match.updatedAt,
				removal: { kind: "saved", mode },
			});
	}
	const seats = new Map(
		[...storedTableSeats(), ...tabSeats()].map((s) => [
			s.sessionId,
			s.participantId,
		]),
	);
	// A puzzle is proven by its host's account or guest id, not by a seat that
	// outlives a sign-out.
	const puzzles = listLocalSudokuSessions().map((puzzle) => puzzle.sessionId);
	for (const id of puzzles) seats.delete(id as Id<"gameSessions">);
	return {
		matches,
		seats,
		puzzles,
		hidden: new Set([...hiddenSudokuSessions(), ...hiddenContinueGames()]),
	};
}

export function useHomeGames() {
	const guestId = useGuestId();
	const accountBoard = useAccountBoard();
	const { isAuthenticated, isLoading } = useConvexAuth();
	const rows = useQuery(
		api.sessions.listParticipation,
		isAuthenticated ? {} : "skip",
	);
	const [local, setLocal] = useState<ReturnType<typeof localGames>>();
	const [welcome, setWelcome] = useState(false);
	useEffect(() => {
		setLocal(localGames());
		setWelcome(rememberFinished([]) !== true);
	}, []);
	const queries = useMemo(
		() =>
			Object.fromEntries(
				Array.from(local?.seats.keys() ?? [], (sessionId) => [
					sessionId,
					{ query: api.sessions.getBundle, args: { sessionId } },
				]),
			),
		[local],
	);
	const bundles = useQueries(queries);
	const seatQueries = useMemo(() => {
		const requests: Record<
			string,
			{
				query: typeof api.sessions.ownSeat;
				args: FunctionArgs<typeof api.sessions.ownSeat>;
			}
		> = {};
		if (guestId)
			for (const [sessionId, participantId] of local?.seats ?? []) {
				if (participantId)
					requests[sessionId] = {
						query: api.sessions.ownSeat,
						args: { sessionId, participantId, guestId },
					};
			}
		return requests;
	}, [local, guestId]);
	const owned = useQueries(seatQueries);
	// Wait for the sign-in and the account's games: a puzzle listed there needs
	// no check, and one that moved to the account must not show first.
	const settled = !isLoading && (!isAuthenticated || rows !== undefined);
	const listed = new Set<string>(rows?.map(({ session }) => session._id));
	const unlisted = settled
		? (local?.puzzles.filter((id) => !listed.has(id)) ?? [])
		: [];
	const puzzles = useQuery(
		api.sudoku.ownSessions,
		guestId && unlisted.length ? { sessionIds: unlisted, guestId } : "skip",
	);
	const items = [...(local?.matches ?? [])];
	const finished: string[] = [];
	const seen = new Set<string>();
	function add(session: HomeSession, participant = "") {
		const { _id, gameType, status, title, _creationTime } = session;
		if (seen.has(_id)) return;
		seen.add(_id);
		if (status === "completed") finished.push(_id);
		if (
			gameType === "bluff-dice" ||
			local?.hidden.has(_id) ||
			(gameType === "sudoku" && accountBoard(_id))
		)
			return;
		if (status !== "active" && status !== "lobby") return;
		const href = (
			session.hostParticipantId === participant ? getHostPath : getSessionPath
		)(gameType, _id, participant);
		if (!href) return;
		// A puzzle leaves the list the Sudoku page keeps, as its own remove does.
		const removal: Removal | undefined =
			gameType === "sudoku"
				? { kind: "puzzle", sessionId: _id }
				: participant
					? {
							kind: "online",
							seat: {
								sessionId: _id,
								participantId: participant as Id<"sessionParticipants">,
								cancellable:
									status === "lobby" &&
									session.hostParticipantId === participant,
							},
						}
					: undefined;
		items.push({
			id: gameType,
			href,
			detail: title,
			time: _creationTime,
			removal,
		});
	}
	for (const { session, participant } of rows ?? [])
		if (!participant.kickedAt && participant.role !== "watcher")
			add(session, participant._id);
	for (const session of puzzles ?? []) add(session);
	for (const [id] of local?.seats ?? []) {
		const bundle = bundles[id] as Bundle | Error | undefined;
		if (seen.has(id) || !bundle || bundle instanceof Error) continue;
		const proof = owned[id];
		// Public roster membership alone cannot prove this seat still belongs to us.
		if (
			typeof proof === "string" &&
			bundle.participants.some(
				(p) => p._id === proof && !p.kickedAt && p.role !== "watcher",
			)
		)
			add(bundle.session, proof);
	}
	const completed = finished.slice(0, 3).join(",");
	useEffect(() => {
		if (completed && rememberFinished(completed.split(",")) === true)
			setWelcome(false);
	}, [completed]);
	return {
		items: items.sort((a, b) => b.time - a.time),
		welcome,
		hide: () => {
			dismissWelcome();
			setWelcome(false);
		},
		/** Takes a game off this browser's list once its question is answered. */
		removeGame: (removal: Removal) => {
			if (removal.kind === "online") hideContinueGame(removal.seat.sessionId);
			else if (removal.kind === "puzzle")
				forgetLocalSudokuSession(removal.sessionId);
			else clearLocalBackgammonGame(removal.mode);
			setLocal(localGames());
		},
	};
}
