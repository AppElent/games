/**
 * A party room's reactions from this phone's seat: the room's latest few, the
 * bubbles to show for the ones that just arrived, and `send` with the 2 s
 * cooldown. A reaction shows once, when it first arrives: the rows already
 * there on the first answer never become bubbles, and each new row shows for
 * what is left of its `REACTION_SHOW_MS` by the server's clock (`serverClock`,
 * which heartbeats keep true, or clock samples without a seat), so reconnecting or waking never replays old
 * ones and a phone clock that runs fast never hides live ones. VoiceOver hears a new reaction politely, at most once
 * every 5 s.
 */
import {
	REACTION_COOLDOWN_MS,
	REACTION_MAX_ON_SCREEN,
	type ReactionEmoji,
	reactionShowMs,
} from "@arcadeclub/core/reactions";
import { useMutation } from "convex/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { api, type Id } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { haptics } from "../../../feedback/haptics";
import { useClockSampling } from "../../sessions/room/use-clock-sampling";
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
	useClockSampling(enabled && !seat);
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

	useEffect(() => {
		if (!rows) return;
		if (!seen.current) {
			seen.current = new Set(rows.map((row) => row._id));
			return;
		}
		const known = seen.current;
		const now = Date.now();
		// Newest first from the server; bubbles rise oldest first.
		const unseen = rows.filter((row) => !known.has(row._id));
		for (const row of unseen) known.add(row._id);
		const serverNow = serverClock.now();
		const fresh: ReactionBubble[] = unseen
			.map((row) => ({ ...row, showMs: reactionShowMs(row.sentAt, serverNow) }))
			.filter((bubble) => bubble.showMs > 0)
			.reverse();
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
	}, [rows, viewerId]);

	useEffect(() => {
		const pending = timers.current;
		return () => {
			for (const timer of pending) clearTimeout(timer);
		};
	}, []);

	return bubbles;
}
