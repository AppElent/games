/**
 * The player's dailies on this phone. A guest's are kept on the phone. A
 * signed-in player's come from their account, with what this phone solved and
 * the account may not have yet on top, so the streak is right at once, also
 * offline.
 */
import {
	type DailyHistory,
	EMPTY_HISTORY,
	guestSolves,
	historyWith,
	localDailyDate,
} from "@arcadeclub/core/sudoku-daily";
import type { DailyCopy } from "@arcadeclub/core/sudoku-daily-view";
import { useAuth } from "@clerk/expo";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { haptics } from "../../../feedback/haptics";
import { useI18n } from "../../../i18n";
import { useBackendAuthReady } from "../../sessions/use-backend-auth-ready";
import {
	listSudokuSaves,
	onSudokuSaveWritten,
	sudokuSaveHref,
	writeSudokuSave,
} from "../saves/sudoku-save-store";
import { createDailySave } from "./create-daily-save";
import {
	dailySolveOf,
	guestDaysMoved,
	onDailiesWritten,
	readAccountHistory,
	readGuestDays,
	startGuestDaily,
	writeAccountHistory,
} from "./daily-store";

/** How long a first visit waits for the account before it shows no streak. */
const ANSWER_TIMEOUT_MS = 4000;

export function useDailyCopy(): DailyCopy {
	const { t, locale } = useI18n();
	return useMemo(() => ({ sudoku: t.games.sudoku, locale }), [t, locale]);
}

/** The player's date. Midnight passes on an open screen: coming back looks again. */
function useLocalDate() {
	const [today, setToday] = useState(() => localDailyDate());
	const look = useCallback(() => setToday(localDailyDate()), []);
	useFocusEffect(look);
	useEffect(() => {
		const foreground = AppState.addEventListener("change", (state) => {
			if (state === "active") look();
		});
		return () => foreground.remove();
	}, [look]);
	return today;
}

function readPhone(owner: string | null) {
	return {
		saves: listSudokuSaves(owner).filter((save) => save.daily),
		days: readGuestDays(),
		moved: guestDaysMoved(),
	};
}

/** What the phone's own stores hold, kept current. */
function usePhoneDailies(owner: string | null) {
	const [held, setHeld] = useState(() => ({ owner, ...readPhone(owner) }));
	const refresh = useCallback(
		() => setHeld({ owner, ...readPhone(owner) }),
		[owner],
	);
	useEffect(() => {
		refresh();
		const stopSaves = onSudokuSaveWritten(refresh);
		const stopDays = onDailiesWritten(refresh);
		return () => {
			stopSaves();
			stopDays();
		};
	}, [refresh]);
	return held.owner === owner ? held : { owner, ...readPhone(owner) };
}

function useTimeUp(ms: number) {
	const [up, setUp] = useState(false);
	useEffect(() => {
		const timer = setTimeout(() => setUp(true), ms);
		return () => clearTimeout(timer);
	}, [ms]);
	return up;
}

/** The account's history: live, else as last answered; null while unknown. */
function useAccountHistory(owner: string | null, today: string) {
	const { ready } = useBackendAuthReady();
	const answer = useQuery(
		api.sudokuDaily.history,
		owner && ready ? { today } : "skip",
	);
	const waited = useTimeUp(ANSWER_TIMEOUT_MS);
	useEffect(() => {
		if (owner && answer) writeAccountHistory(owner, answer);
	}, [owner, answer]);
	if (!owner) return null;
	const known = answer ?? readAccountHistory(owner);
	const playing = (date: string) =>
		answer?.days.find((day) => day.date === date)?.playing;
	// Live: the server answered, or stopped being waited for.
	const live = answer !== undefined || waited;
	if (known) return { history: known, playing, live };
	// Null is an answer: no history the server can give for this date.
	return answer === null || waited
		? { history: EMPTY_HISTORY, playing, live }
		: null;
}

/** Null while a signed-in player's history is still on its way. */
export function useSudokuDaily() {
	const router = useRouter();
	const { isSignedIn, userId } = useAuth();
	const owner = isSignedIn && userId ? userId : null;
	const today = useLocalDate();
	const { saves, days, moved } = usePhoneDailies(owner);
	const account = useAccountHistory(owner, today);
	if (owner && !account) return null;

	const solves = [
		...guestSolves(days),
		...saves.flatMap((save) => dailySolveOf(save) ?? []),
	];
	const history: DailyHistory = historyWith(
		account?.history ?? EMPTY_HISTORY,
		solves,
		today,
	);

	/** The unfinished board of `date`: what `/sudoku/[id]` opens, and its time. */
	const boardOf = (date: string): { id: string; seconds: number } | null => {
		const remote = account?.playing(date);
		const save = saves.find(
			(item) =>
				item.status !== "completed" &&
				(owner ? item.daily?.date === date : item.id === days[date]?.saveId),
		);
		if (!save) {
			return remote ? { id: remote.sessionId, seconds: remote.seconds } : null;
		}
		const played = save.cloud?.synced ? remote : undefined;
		return { id: save.id, seconds: played?.seconds ?? save.elapsedSeconds };
	};

	/** Opens the board of `date`, or starts one; `replay` starts a fresh one. */
	const play = (date: string, { replay = false } = {}) => {
		haptics.selectionChanged();
		const board = replay ? null : boardOf(date);
		if (board) {
			router.push(sudokuSaveHref(board.id));
			return;
		}
		const save = createDailySave(date, { replay });
		writeSudokuSave(
			owner ? { ...save, cloud: { userId: owner, synced: false } } : save,
		);
		if (!owner && !replay) startGuestDaily(date, save.id);
		router.push(sudokuSaveHref(save.id));
	};

	return {
		today,
		history,
		boardOf,
		play,
		signedIn: owner !== null,
		/**
		 * The history is the server's, or as good as it gets offline; false
		 * while a signed-in player's last saved copy stands in for it.
		 */
		live: account?.live ?? true,
		/** Guest days moved to this account, and the player has not read so yet. */
		moved: owner !== null && moved,
	};
}

export type SudokuDaily = NonNullable<ReturnType<typeof useSudokuDaily>>;
