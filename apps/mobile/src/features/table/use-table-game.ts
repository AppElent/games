/**
 * This phone's view of a table game (cards, dice): the seat it holds, the live
 * state, and every move it can make. Reopening takes the same seat back, so a
 * game survives a restart.
 */
import { gameErrorData, gameErrorMessage } from "@arcadeclub/core/errors";
import type { GameType } from "@arcadeclub/core/games";
import type { SESSION_STATUSES } from "@arcadeclub/core/sessions";
import { type SoundTable, tableSoundState } from "@arcadeclub/core/table-sound";
import { useConvexAuth, useMutation } from "convex/react";
import type {
	DefaultFunctionArgs,
	FunctionArgs,
	FunctionReference,
	FunctionReturnType,
} from "convex/server";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Id } from "../../convex/api";
import { useQuery } from "../../convex/query-cache";
import { cue, useSoundCues } from "../../feedback/cue";
import { useI18n } from "../../i18n";
import { useHeartbeat } from "../sessions/room/use-heartbeat";
import { useRoomClosed } from "../sessions/room/use-room-closed";
import {
	findSeat,
	forgetSeat,
	rememberSeat,
	type Seat,
} from "../sessions/session-seats";

type Creds = Seat & { seatSecret: string };
type Mutation<Args extends DefaultFunctionArgs> = FunctionReference<
	"mutation",
	"public",
	Args
>;

/** What `convex/lib/tableGames.ts` gives every table game module. */
export type TableModule = {
	getTable: FunctionReference<
		"query",
		"public",
		{
			sessionId: string;
			participantId?: Id<"sessionParticipants">;
			seatSecret?: string;
		},
		{ session: { status: (typeof SESSION_STATUSES)[number] } } | null
	>;
	takeSeat: Mutation<Creds>;
	reclaimSeat: FunctionReference<
		"mutation",
		"public",
		{ sessionId: Id<"gameSessions"> },
		{ participantId: Id<"sessionParticipants">; seatSecret: string } | null
	>;
	act: Mutation<Creds & { action: unknown }>;
	addBot: Mutation<Creds>;
	removeSeat: Mutation<Creds & { seat: number }>;
	start: Mutation<Creds>;
	rematch: Mutation<Creds>;
	setAutopilot: Mutation<Creds & { seat: number; on: boolean }>;
};

/** The failure messages a table shows, in the game's own words. */
export type TableGameWords = {
	seatError: string;
	couldNotChange: string;
	couldNotStart: string;
	actionFailed: string;
};

export type TableBundle<M extends TableModule> = NonNullable<
	FunctionReturnType<M["getTable"]>
>;

const ERROR_VISIBLE_MS = 4_000;

/** This phone's seat at the table, with the secret that proves it. */
function storedSeat(sessionId: string): Creds | null {
	const seat = findSeat(sessionId);
	return seat?.seatSecret
		? {
				sessionId: seat.sessionId,
				participantId: seat.participantId,
				seatSecret: seat.seatSecret,
			}
		: null;
}

export function useTableGame<M extends TableModule>(
	module: M,
	gameType: Extract<GameType, "card-games" | "dice-games">,
	sessionId: string,
	words: TableGameWords,
) {
	const id = sessionId as Id<"gameSessions">;
	const { t } = useI18n();
	const [seat, setSeat] = useState(() => storedSeat(sessionId));
	const [seatSettled, setSeatSettled] = useState(seat === null);
	// Whether this account has asked for its seat back on this phone yet.
	const [reclaimed, setReclaimed] = useState(false);
	// A stored seat was turned away and its error waits to see if the reclaim
	// finds the account's seat instead.
	const seatRefused = useRef(false);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState("");
	const errorTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined,
	);
	const inFlight = useRef(false);

	const table = useQuery(module.getTable as TableModule["getTable"], {
		sessionId: id,
		participantId: seat?.participantId,
		seatSecret: seat?.seatSecret,
	}) as FunctionReturnType<M["getTable"]> | undefined;
	const tableExists = Boolean(table);
	const closed = useRoomClosed(
		sessionId,
		table && { status: table.session.status },
		seat?.participantId,
	);
	// The secret settles a guest's seat straight away. An account-held seat waits
	// for this, so failing before it's known costs nothing and is tried again.
	const { isLoading: authLoading, isAuthenticated } = useConvexAuth();
	// A signed-in player with no seat here (a new phone, or a stored one turned
	// away) asks once whether their account sits at the table. A guest has
	// nothing to ask for, so only a settled sign-in holds the table.
	const needsReclaim = !seat && !reclaimed && isAuthenticated;
	const canReclaim = useRef(false);
	canReclaim.current = !reclaimed && isAuthenticated;

	// Signing out, or into another account, ends the seat the last account held:
	// the next sign-in asks for its own.
	const wasSignedIn = useRef(false);
	const signedOut = useRef(false);
	useEffect(() => {
		if (!isAuthenticated) {
			signedOut.current = wasSignedIn.current;
			return;
		}
		wasSignedIn.current = true;
		if (signedOut.current) {
			signedOut.current = false;
			forgetSeat(sessionId);
			setSeat(null);
			setSeatSettled(true);
			setReclaimed(false);
		}
	}, [isAuthenticated, sessionId]);

	const takeSeat = useMutation(module.takeSeat);
	const reclaimSeat = useMutation(module.reclaimSeat);
	const actMutation = useMutation(module.act as TableModule["act"]);
	const addBotMutation = useMutation(module.addBot);
	const removeSeatMutation = useMutation(module.removeSeat);
	const startMutation = useMutation(module.start);
	const rematchMutation = useMutation(module.rematch);
	const autopilotMutation = useMutation(module.setAutopilot);

	const participantId = seat?.participantId;
	const seatSecret = seat?.seatSecret;

	const showError = useCallback((message: string) => {
		setError(message);
		cue("error");
		clearTimeout(errorTimer.current);
		errorTimer.current = setTimeout(() => setError(""), ERROR_VISIBLE_MS);
	}, []);

	const { seatError } = words;
	useEffect(() => {
		if (!participantId || !seatSecret || !tableExists) return;
		let active = true;
		takeSeat({ sessionId: id, participantId, seatSecret })
			.catch((caught) => {
				// Turned away or the seat belongs to another device: watch instead.
				// Anything else may pass, and must not cost a guest their seat.
				const code = gameErrorData(caught)?.code;
				if (authLoading && code === "cardsSeatCredential") return;
				if (code === "cardsSeatCredential" || code === "notInGame") {
					forgetSeat(sessionId);
				}
				if (active) {
					setSeat(null);
					// An account may get its seat back below; only say so if it doesn't.
					if (canReclaim.current) {
						seatRefused.current = true;
					} else {
						showError(seatError);
					}
				}
			})
			.finally(() => {
				if (active) setSeatSettled(true);
			});
		return () => {
			active = false;
		};
	}, [
		id,
		sessionId,
		participantId,
		seatSecret,
		tableExists,
		authLoading,
		takeSeat,
		showError,
		seatError,
	]);

	useEffect(() => {
		if (!needsReclaim || !tableExists) return;
		let active = true;
		reclaimSeat({ sessionId: id })
			.then((found) => {
				if (!active || !found) return;
				seatRefused.current = false;
				rememberSeat({ sessionId: id, gameType, ...found });
				setReclaimed(true);
				setSeat({ sessionId: id, ...found });
			})
			// Failing to reclaim leaves the player watching, as before.
			.catch(() => {})
			.finally(() => {
				if (!active) return;
				setReclaimed(true);
				if (seatRefused.current) {
					seatRefused.current = false;
					showError(seatError);
				}
			});
		return () => {
			active = false;
		};
	}, [
		needsReclaim,
		tableExists,
		id,
		gameType,
		reclaimSeat,
		showError,
		seatError,
	]);

	useSoundCues(
		table
			? tableSoundState(
					table as unknown as SoundTable,
					gameType === "card-games" ? "cards" : "dice",
				)
			: null,
	);

	// A closed room is no seat to keep warm.
	useHeartbeat(closed ? undefined : participantId);

	useEffect(() => () => clearTimeout(errorTimer.current), []);

	async function run(move: () => Promise<unknown>, fallback: string) {
		// One move at a time, so a double tap can't reach the server as two.
		if (inFlight.current) return;
		inFlight.current = true;
		setPending(true);
		setError("");
		try {
			await move();
		} catch (caught) {
			// Someone else dealt the next round or rematch first: nothing went wrong.
			if (gameErrorData(caught)?.code !== "currentGameNotFinished") {
				showError(gameErrorMessage(t, caught, fallback));
			}
		} finally {
			inFlight.current = false;
			setPending(false);
		}
	}

	function withSeat(
		move: (seated: Creds) => Promise<unknown>,
		fallback: string,
	) {
		if (seat) void run(() => move(seat), fallback);
	}

	return {
		table,
		closed,
		loading:
			table === undefined || (tableExists && (!seatSettled || needsReclaim)),
		pending,
		error,
		act: (action: FunctionArgs<M["act"]>["action"]) =>
			withSeat(
				(seated) => actMutation({ ...seated, action }),
				words.actionFailed,
			),
		addBot: () => withSeat(addBotMutation, words.couldNotChange),
		removeSeat: (index: number) =>
			withSeat(
				(seated) => removeSeatMutation({ ...seated, seat: index }),
				words.couldNotChange,
			),
		start: () => withSeat(startMutation, words.couldNotStart),
		rematch: () => withSeat(rematchMutation, words.couldNotStart),
		setAutopilot: (index: number, on: boolean) =>
			withSeat(
				(seated) => autopilotMutation({ ...seated, seat: index, on }),
				words.actionFailed,
			),
	};
}

export type TableGameControls<M extends TableModule> = ReturnType<
	typeof useTableGame<M>
>;
