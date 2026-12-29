import {
	type TableAnnouncer as Announcer,
	createTableAnnouncer,
	type Schedule,
	type TableNews,
} from "@arcadeclub/core/table-announce";
import { useEffect, useRef, useState } from "react";

/** Real timers for the shared announcer. */
const afterMs: Schedule = (run, ms) => {
	const id = setTimeout(run, ms);
	return () => clearTimeout(id);
};

/**
 * The table's one live region for screen readers. Two polite regions that
 * change in the same render are read in whatever order the browser picks, so
 * a player heard whose turn it was before the move that ended the last one.
 * This speaks the move first, then the turn, but only when the turn changed
 * (`createTableAnnouncer`). The visible turn and event lines carry no
 * `aria-live` of their own.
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
	const announcer = useRef<Announcer | null>(null);
	announcer.current ??= createTableAnnouncer(
		{ news, turn },
		(text) => setMessage((previous) => ({ id: (previous?.id ?? 0) + 1, text })),
		afterMs,
	);

	const seq = news?.seq ?? null;
	const text = news?.text ?? null;
	useEffect(() => {
		announcer.current?.update(
			seq === null || text === null ? null : { seq, text },
			turn,
		);
	}, [seq, text, turn]);

	useEffect(() => () => announcer.current?.dispose(), []);

	return (
		<p className="sr-only" aria-live="polite" data-testid="table-announcer">
			{/* A new node per message, so a repeated sentence is spoken again. */}
			{message ? <span key={message.id}>{message.text}</span> : null}
		</p>
	);
}
