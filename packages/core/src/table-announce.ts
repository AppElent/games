/**
 * How a card or dice table reads its moves out to screen readers, on the web
 * and the phone: the latest move first, then whose turn it is when that changed.
 */

/** The latest move as a sentence; `seq` tells two identical moves apart. */
export type TableNews = { seq: number; text: string } | null;

/**
 * The news since `heardSeq`, the latest event the client already passed on.
 * One update can carry several moves (your score and the computer's first
 * roll), so `tell` gets the index of every unheard event, in order, and each
 * is said. When the run does not follow on from what was heard (a reconnect
 * skipped events, or a rematch restarted the count), only `latest` is said,
 * not a backlog.
 */
export function newsSince<E extends { seq: number }>(
	events: readonly E[],
	heardSeq: number | null,
	tell: (unheard: readonly number[]) => string,
	latest: () => string,
): TableNews {
	const last = events.at(-1);
	if (!last) {
		return null;
	}
	const unheard = events.flatMap((event, index) =>
		heardSeq === null || event.seq > heardSeq ? [index] : [],
	);
	const followsOn =
		heardSeq === null ||
		(unheard.length > 0 && events[unheard[0]].seq === heardSeq + 1);
	const text = followsOn
		? tell(unheard)
		: last.seq === heardSeq
			? ""
			: latest();
	return text ? { seq: last.seq, text } : null;
}

/** Lines said one after another, a full stop between those without one. */
export function joinSentences(lines: readonly string[]): string {
	return lines
		.map((line, index) =>
			index < lines.length - 1 && !/[.!?…]$/.test(line) ? `${line}.` : line,
		)
		.join(" ");
}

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

/** Collects a table's moves and speaks them once the table settles. */
export type TableAnnouncer = {
	/** Call on every change of the latest move or whose turn it is. */
	update(news: TableNews, turn: string | null): void;
	/** Drops anything still waiting to be spoken. */
	dispose(): void;
};

/** Runs `run` after `ms`; the returned function cancels it. */
export type Schedule = (run: () => void, ms: number) => () => void;

/**
 * What is on the table when it opens is already on screen, so only changes
 * are spoken: the moves first, then the turn, but only when the turn changed.
 * `speak` gets one sentence per settle, never the turn before its move.
 */
export function createTableAnnouncer(
	opening: { news: TableNews; turn: string | null },
	speak: (text: string) => void,
	schedule: Schedule,
): TableAnnouncer {
	let seen = opening.news?.seq ?? null;
	let spokenTurn = opening.turn;
	let latestTurn = opening.turn;
	// The turn moved during this batch, even if it came back to where it was.
	let turnMoved = false;
	let pending: string[] = [];
	let cancel: (() => void) | null = null;

	const flush = () => {
		cancel = null;
		const now = latestTurn;
		const text = announcementText(
			pending,
			now === spokenTurn && !turnMoved ? null : now,
		);
		pending = [];
		spokenTurn = now;
		turnMoved = false;
		if (text) {
			speak(text);
		}
	};

	return {
		update(news, turn) {
			if (turn !== latestTurn) {
				turnMoved = true;
			}
			latestTurn = turn;
			if (news?.text && news.seq !== seen) {
				seen = news.seq;
				pending = queueNews(pending, news.text);
			}
			if (pending.length === 0 && turn === spokenTurn && !turnMoved) {
				return;
			}
			cancel?.();
			cancel = schedule(flush, ANNOUNCE_SETTLE_MS);
		},
		dispose() {
			cancel?.();
			cancel = null;
		},
	};
}
