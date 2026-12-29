import { useEffect, useRef, useState } from "react";

/** The latest move as a sentence; `seq` tells two identical moves apart. */
export type TableNews = { seq: number; text: string } | null;

/**
 * How long the table stays quiet before speaking. Computer moves that land
 * closer together than this (Yatzy's three rolls) are read out together.
 */
export const ANNOUNCE_SETTLE_MS = 600;

/**
 * Adds a move to the lines waiting to be spoken. A line that repeats the one
 * before and adds to it (a play, then the play and what it caused) replaces it;
 * the same line again is a new move (two identical rolls) and is kept.
 */
export function queueNews(pending: readonly string[], text: string): string[] {
	const last = pending.at(-1);
	if (
		last !== undefined &&
		text.length > last.length &&
		text.startsWith(last)
	) {
		return [...pending.slice(0, -1), text];
	}
	return [...pending, text];
}

/** What happened first, then whose turn it is, each ending as a sentence. */
export function announcementText(
	lines: readonly string[],
	turn: string | null,
): string {
	return [...lines, turn ?? ""]
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line) => (/[.!?…]$/.test(line) ? line : `${line}.`))
		.join(" ");
}

/**
 * The table's one live region for screen readers. Two polite regions that
 * change in the same render are read in whatever order the browser picks, so
 * a player heard whose turn it was before the move that ended the last one.
 * This speaks the move first, then the turn, but only when the turn changed.
 * The visible turn and event lines carry no `aria-live` of their own.
 */
export function TableAnnouncer({
	news,
	turn,
}: {
	news: TableNews;
	/** Whose turn it is, or null when no one has it. */
	turn: string | null;
}) {
	const [message, setMessage] = useState<{ id: number; text: string } | null>(
		null,
	);
	// What is on the table when it opens is already on screen; only changes are spoken.
	const seen = useRef(news?.seq ?? null);
	const spokenTurn = useRef(turn);
	const pending = useRef<string[]>([]);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const latestTurn = useRef(turn);
	latestTurn.current = turn;

	const seq = news?.seq ?? null;
	const text = news?.text ?? null;
	useEffect(() => {
		if (seq !== null && text !== null && seq !== seen.current) {
			seen.current = seq;
			pending.current = queueNews(pending.current, text);
		}
		if (pending.current.length === 0 && turn === spokenTurn.current) {
			return;
		}
		if (timer.current) {
			clearTimeout(timer.current);
		}
		timer.current = setTimeout(() => {
			timer.current = null;
			const now = latestTurn.current;
			const spoken = announcementText(
				pending.current,
				now === spokenTurn.current ? null : now,
			);
			pending.current = [];
			spokenTurn.current = now;
			if (spoken) {
				setMessage((previous) => ({
					id: (previous?.id ?? 0) + 1,
					text: spoken,
				}));
			}
		}, ANNOUNCE_SETTLE_MS);
	}, [seq, text, turn]);

	useEffect(
		() => () => {
			if (timer.current) {
				clearTimeout(timer.current);
			}
		},
		[],
	);

	return (
		<p className="sr-only" aria-live="polite" data-testid="table-announcer">
			{/* A new node per message, so a repeated sentence is spoken again. */}
			{message ? <span key={message.id}>{message.text}</span> : null}
		</p>
	);
}
