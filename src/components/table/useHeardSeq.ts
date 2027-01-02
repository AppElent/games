import { useEffect, useRef } from "react";

/**
 * The seq of the latest table event already passed to the announcer, so the
 * next render can say everything after it: one update can carry several moves.
 * A table opens with its events heard: what is on screen stays quiet.
 */
export function useHeardSeq(events: readonly { seq: number }[]) {
	const latestSeq = events.at(-1)?.seq ?? null;
	const heardSeq = useRef(latestSeq);
	useEffect(() => {
		heardSeq.current = latestSeq;
	}, [latestSeq]);
	return heardSeq.current;
}
