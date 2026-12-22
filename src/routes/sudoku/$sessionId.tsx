import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";
import { useConvexAuth, useQuery } from "convex/react";
import {
	Activity,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { FullscreenGamePage } from "#/components/games/FullscreenGamePage";
import {
	pageShell,
	SessionBundleRoute,
} from "#/components/games/SessionBundleRoute";
import { useAccountBoard } from "#/components/sudoku/daily/use-account-board";
import { useDailyPlay } from "#/components/sudoku/daily/use-daily-play";
import { SoloPuzzle } from "#/components/sudoku/SoloPuzzle";
import type { PuzzleMove } from "#/components/sudoku/useSoloPuzzleSession";
import { useGuestId } from "#/lib/games/sessions";
import { useMessages } from "#/lib/i18n";
import { pageHead } from "#/lib/page-title";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

export const Route = createFileRoute("/sudoku/$sessionId")({
	component: SudokuSessionPage,
	staticData: { fullscreen: true },
	head: ({ matches }) => pageHead(matches, (m) => m.catalog.sudoku.title),
});

function SudokuSessionPage() {
	const messages = useMessages();
	const { sessionId } = Route.useParams();
	const guestId = useGuestId();
	const { isLoading: authLoading } = useConvexAuth();
	// Only the puzzle's host may read it: the guest id proves a guest's
	// puzzle, the account an account's. Asking before either is known would
	// show "not found" for a moment.
	const bundle = useQuery(
		api.sudoku.getBundle,
		guestId && !authLoading
			? { sessionId: sessionId as Id<"gameSessions">, guestId }
			: "skip",
	);
	const daily = useDailyPlay(sessionId, bundle?.daily ?? null);
	const accountBoard = useAccountBoard()(sessionId);
	const navigate = useNavigate();
	const [attempt, setAttempt] = useState<{
		target: string;
		retry: boolean;
	} | null>(null);
	const [left, setLeft] = useState<string | null>(null);
	// The board is hidden while its handover is pending, which stops its own
	// pause on leaving, so this page passes the player's leaving on to it.
	const shown = useRef<string | null>(null);
	const pauseHidden = useRef<((unloading: boolean) => void) | null>(null);
	useLayoutEffect(() => {
		shown.current = sessionId;
		const onPageHide = () => pauseHidden.current?.(true);
		window.addEventListener("pagehide", onPageHide);
		return () => {
			window.removeEventListener("pagehide", onPageHide);
			shown.current = null;
			const pause = pauseHidden.current;
			// StrictMode sets the same page up again in this turn.
			queueMicrotask(() => {
				if (shown.current !== sessionId) pause?.(false);
			});
		};
	}, [sessionId]);
	// Allow one attempt while this account owns the target. Ownership can
	// change before a pending offline write rejects.
	const target = accountBoard?.sessionId;
	useEffect(() => {
		setAttempt((last) =>
			last && last.target !== target && !last.retry
				? { ...last, retry: true }
				: last,
		);
	}, [target]);

	// Signing in moved the guest's board while it is open here.
	const move = useMemo((): PuzzleMove | undefined => {
		if (!accountBoard) return undefined;
		const retry = attempt?.target === accountBoard.sessionId;
		if (retry && !attempt.retry) return undefined;
		const to = accountBoard.sessionId as Id<"gameSessions">;
		const open = () =>
			navigate({
				to: "/sudoku/$sessionId",
				params: { sessionId: to },
				replace: true,
			});
		return {
			sessionId: to,
			copied: accountBoard.copied,
			retry,
			leave: (sent, pause) => {
				pauseHidden.current = pause;
				setAttempt({ target: to, retry: false });
				setLeft(sessionId);
				const stay = () => {
					setLeft(null);
				};
				sent.then((saved) => {
					if (!saved) stay();
					// The player may have gone to another page meanwhile.
					else if (shown.current === sessionId) open();
				}, stay);
			},
		};
	}, [accountBoard, attempt, navigate, sessionId]);
	if (accountBoard && bundle === null) {
		return (
			<Navigate
				to="/sudoku/$sessionId"
				params={{ sessionId: accountBoard.sessionId }}
				replace
			/>
		);
	}
	return (
		<SessionBundleRoute
			bundle={bundle}
			title={messages.catalog.sudoku.title}
			shell={pageShell(messages.catalog.sudoku.title)}
			loading={messages.games.sudoku.session.loadingPuzzle}
			notFound={messages.games.sudoku.session.puzzleNotFound}
		>
			{(loaded) => (
				<>
					{left === sessionId &&
						pageShell(messages.catalog.sudoku.title)(
							messages.games.sudoku.session.loadingPuzzle,
							"loading",
						)}
					{/* Suspend input and timers without discarding the local board. */}
					<Activity mode={left === sessionId ? "hidden" : "visible"}>
						<FullscreenGamePage
							title={loaded.session.title}
							// Wide enough on desktop for the board and the 360px
							// controls column side by side; narrower would squeeze
							// the keypad.
							maxWidthClassName="max-w-2xl lg:max-w-5xl"
						>
							<SoloPuzzle
								// Remount when switching sessions so local state resets.
								key={loaded.session._id}
								sessionId={loaded.session._id}
								title={loaded.session.title}
								state={loaded.state}
								daily={daily}
								move={move}
							/>
						</FullscreenGamePage>
					</Activity>
				</>
			)}
		</SessionBundleRoute>
	);
}
