import { getBackgammonWinner } from "@arcadeclub/core/backgammon";
import { hasLocalMatchMoved } from "@arcadeclub/core/backgammon-local";
import type { GameType } from "@arcadeclub/core/games";
import { useConvexAuth, useQueries, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useMemo, useState } from "react";
import { loadLocalBackgammonGame } from "#/lib/games/backgammon-local";
import { getHostPath, getSessionPath } from "#/lib/games/catalog";
import { tabSeats } from "#/lib/games/seat";
import {
	hiddenSudokuSessions,
	listLocalSudokuSessions,
} from "#/lib/games/sudoku-local";
import { dismissWelcome, rememberFinished } from "#/lib/games/welcome";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useAccountBoard } from "../sudoku/daily/use-account-board";

type Item = { id: GameType; href: string; detail?: string; time: number };
type Bundle = FunctionReturnType<typeof api.sessions.getBundle>;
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
			});
	}
	const seats = new Map(tabSeats().map((s) => [s.sessionId, s.participantId]));
	for (const puzzle of listLocalSudokuSessions()) {
		if (puzzle?.sessionId)
			seats.set(puzzle.sessionId as Id<"gameSessions">, null);
	}
	return { matches, seats, hidden: new Set(hiddenSudokuSessions()) };
}

export function useHomeGames() {
	const accountBoard = useAccountBoard();
	const { isAuthenticated } = useConvexAuth();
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
	const items = [...(local?.matches ?? [])];
	const finished: string[] = [];
	const seen = new Set<string>();
	function add(session: NonNullable<Bundle>["session"], participant: string) {
		const { _id, gameType, status, title, _creationTime } = session;
		if (seen.has(_id)) return;
		seen.add(_id);
		if (status === "completed") finished.push(_id);
		if (
			gameType === "bluff-dice" ||
			(gameType === "sudoku" && (local?.hidden.has(_id) || accountBoard(_id)))
		)
			return;
		if (status !== "active" && status !== "lobby") return;
		const href = (
			session.hostParticipantId === participant ? getHostPath : getSessionPath
		)(gameType, _id, participant);
		if (href)
			items.push({ id: gameType, href, detail: title, time: _creationTime });
	}
	for (const [id, pid] of local?.seats ?? []) {
		const bundle = bundles[id] as Bundle | Error | undefined;
		if (!bundle || bundle instanceof Error) continue;
		if (
			pid
				? bundle.participants.some(
						(p) => p._id === pid && !p.kickedAt && p.role !== "watcher",
					)
				: bundle.session.gameType === "sudoku"
		)
			add(bundle.session, pid ?? "");
	}
	for (const { session, participant } of rows ?? [])
		if (!participant.kickedAt && participant.role !== "watcher")
			add(session, participant._id);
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
	};
}
