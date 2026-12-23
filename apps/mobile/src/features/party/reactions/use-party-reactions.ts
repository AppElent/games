/**
 * A party room's reactions from this phone's seat: the room's latest few, the
 * bubbles to show for the ones that just arrived, and `send` with the 2 s
 * cooldown. A reaction shows once, when it first arrives: the rows already
 * there on the first answer never become bubbles, a row that arrives live
 * shows for the full `REACTION_SHOW_MS`, and the first answer after a reconnect
 * shows only what is left of each row's time (`reactionShowMs`), so opening or
 * reconnecting a room never replays old ones and a fast clock never hides
 * live ones. VoiceOver hears a new reaction politely, at most once
 * every 5 s.
 */
import {
	REACTION_COOLDOWN_MS,
	REACTION_MAX_ON_SCREEN,
	REACTION_SHOW_MS,
	type ReactionEmoji,
	reactionShowMs,
} from "@arcadeclub/core/reactions";
import { useConvexConnectionState, useMutation } from "convex/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { api, type Id } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { haptics } from "../../../feedback/haptics";
import { serverClock } from "../../sessions/room/use-presence-now";
import type { SeatArgs } from "../../sessions/use-seated-session";

export type ReactionRow = {
	_id: string;
	participantId: string;
	emoji: string;
	sentAt: number;
};

/** A reaction on screen, with how long it has left. */
export type ReactionBubble = ReactionRow & { showMs: number };

/** The gap between two spoken reactions. */
export const REACTION_ANNOUNCE_GAP_MS = 5000;

export function usePartyReactions({
	sessionId,
	seat,
	enabled,
	announce,
}: {
	sessionId: string;
	seat: SeatArgs | null;
	enabled: boolean;
	/** What VoiceOver says for a new reaction from someone else. */
	announce: (row: ReactionRow) => string;
}) {
	const rows = useQuery(
		api.reactions.recent,
		enabled ? { sessionId: sessionId as Id<"gameSessions"> } : "skip",
	);
	const bubbles = useArrivals(rows, seat?.participantId, announce);
	const sendMutation = useMutation(api.reactions.send);
	const [cooling, setCooling] = useState(false);
	const cooldown = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(
		() => () => {
			if (cooldown.current) clearTimeout(cooldown.current);
		},
		[],
	);

	const send = useCallback(
		(emoji: ReactionEmoji) => {
			if (!seat || cooling) return;
			haptics.selectionChanged();
			setCooling(true);
			cooldown.current = setTimeout(
				() => setCooling(false),
				REACTION_COOLDOWN_MS,
			);
			// A refused or failed reaction just doesn't show; nothing to tell.
			sendMutation({ ...seat, emoji }).catch(() => {});
		},
		[seat, cooling, sendMutation],
	);

	return { bubbles, cooling, send };
}

/** The rows that arrived after the first answer, each for `reactionShowMs`. */
function useArrivals(
	rows: readonly ReactionRow[] | undefined,
	viewerId: string | undefined,
	announce: (row: ReactionRow) => string,
) {
	const seen = useRef<Set<string> | null>(null);
	const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
	const lastSpoken = useRef(Number.NEGATIVE_INFINITY);
	const [bubbles, setBubbles] = useState<ReactionBubble[]>([]);
	const speak = useRef(announce);
	speak.current = announce;
	const backlog = useReconnectBacklog();

	useEffect(() => {
		if (!rows) return;
		if (!seen.current) {
			seen.current = new Set(rows.map((row) => row._id));
			return;
		}
		const known = seen.current;
		const before = new Set(known);
		const now = Date.now();
		const timing = { backlog: backlog.current, serverNow: serverClock.now() };
		// Newest first from the server; bubbles rise oldest first.
		const fresh: ReactionBubble[] = [];
		for (const row of [...rows].reverse()) {
			if (known.has(row._id)) continue;
			known.add(row._id);
			const showMs = reactionShowMs(row.sentAt, timing);
			if (showMs > 0) fresh.push({ ...row, showMs });
		}
		if (rows.some((row) => !before.has(row._id))) {
			backlog.current = false;
		}
		if (fresh.length === 0) return;
		for (const bubble of fresh) {
			const timer = setTimeout(() => {
				timers.current.delete(timer);
				setBubbles((current) => current.filter((b) => b._id !== bubble._id));
			}, bubble.showMs);
			timers.current.add(timer);
		}
		setBubbles((current) =>
			[...current, ...fresh].slice(-REACTION_MAX_ON_SCREEN),
		);
		const heard = fresh.filter((row) => row.participantId !== viewerId).at(-1);
		if (heard && now - lastSpoken.current >= REACTION_ANNOUNCE_GAP_MS) {
			lastSpoken.current = now;
			AccessibilityInfo.announceForAccessibilityWithOptions?.(
				speak.current(heard),
				{ queue: true },
			);
		}
	}, [rows, viewerId, backlog]);

	useEffect(() => {
		const pending = timers.current;
		return () => {
			for (const timer of pending) clearTimeout(timer);
		};
	}, []);

	return bubbles;
}

/**
 * Whether the next new rows are a reconnect's backlog rather than live
 * arrivals: true from a dropped connection until new rows come in (the caller
 * clears it),
 * or until `REACTION_SHOW_MS` after it is back, when anything older is gone.
 */
function useReconnectBacklog() {
	const online = useConvexConnectionState().isWebSocketConnected;
	const flag = useRef(false);
	useEffect(() => {
		if (!online) {
			flag.current = true;
			return;
		}
		if (!flag.current) return;
		const timer = setTimeout(() => {
			flag.current = false;
		}, REACTION_SHOW_MS);
		return () => clearTimeout(timer);
	}, [online]);
	return flag;
}
