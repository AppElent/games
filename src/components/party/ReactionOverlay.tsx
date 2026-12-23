import {
	REACTION_MAX_ON_SCREEN,
	REACTION_SHOW_MS,
	reactionShowMs,
} from "@arcadeclub/core/reactions";
import { useConvexConnectionState } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { serverClock } from "#/lib/games/use-presence-now";
import { RoomAvatar } from "./RoomAvatar";
import "./party.css";

export type ReactionRow = {
	_id: string;
	participantId: string;
	emoji: string;
	sentAt: number;
};

type Bubble = ReactionRow & { left: number };

/** A steady spot across the screen per reaction, so a re-render never moves it. */
function spotOf(id: string) {
	let hash = 0;
	for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	return 8 + (hash % 78);
}

/**
 * The reactions to animate: each one once, when it first arrives. Rows already
 * there on the first answer (a reload, a TV that just opened) never play. A
 * row that arrives live shows for the full time; the first answer after a
 * reconnect only shows what is left of each row's time (`reactionShowMs`), so
 * old reactions never replay and a fast clock never hides live ones.
 */
export function useArrivingReactions(rows: readonly ReactionRow[] | undefined) {
	const seen = useRef<Set<string> | null>(null);
	const [bubbles, setBubbles] = useState<Bubble[]>([]);
	const timers = useRef<number[]>([]);
	const backlog = useReconnectBacklog();

	useEffect(() => {
		if (!rows) return;
		if (seen.current === null) {
			seen.current = new Set(rows.map((row) => row._id));
			return;
		}
		const known = seen.current;
		const timing = { backlog: backlog.current, serverNow: serverClock.now() };
		const unseen = rows.filter((row) => !known.has(row._id));
		for (const row of unseen) known.add(row._id);
		if (unseen.length > 0) {
			backlog.current = false;
		}
		// Newest first from the server; play them in the order they were sent.
		const fresh = unseen
			.map((row) => ({ row, remaining: reactionShowMs(row.sentAt, timing) }))
			.filter(({ remaining }) => remaining > 0)
			.reverse();
		if (fresh.length === 0) return;
		setBubbles((current) =>
			[
				...current,
				...fresh.map(({ row }) => ({ ...row, left: spotOf(row._id) })),
			].slice(-REACTION_MAX_ON_SCREEN),
		);
		for (const { row, remaining } of fresh) {
			timers.current.push(
				window.setTimeout(() => {
					setBubbles((current) => current.filter((b) => b._id !== row._id));
				}, remaining),
			);
		}
	}, [rows, backlog]);

	useEffect(
		() => () => {
			for (const timer of timers.current) window.clearTimeout(timer);
		},
		[],
	);

	return bubbles;
}

/**
 * Reactions rising from the bottom of the screen with the sender's name and
 * disc. The TV draws them large; the web rooms at phone size. Decorative to
 * screen readers: the rooms announce them in words.
 */
export function ReactionOverlay({
	bubbles,
	who,
	scale,
}: {
	bubbles: readonly Bubble[];
	/** The sender's name for their disc, and the label printed ("You" for oneself). */
	who: (participantId: string) => { name: string; label: string };
	scale: "tv" | "room";
}) {
	return (
		<div className="party-bubbles" data-scale={scale} aria-hidden="true">
			{bubbles.map((bubble) => {
				const { name, label } = who(bubble.participantId);
				return (
					<span
						key={bubble._id}
						className="party-bubble"
						data-testid="reaction-bubble"
						style={{ left: `${bubble.left}%` }}
					>
						<span className="party-bubble-emoji">{bubble.emoji}</span>
						<span className="party-bubble-name">
							<RoomAvatar
								name={name}
								size={scale === "tv" ? "calc(var(--tv-u) * 1.1)" : "20px"}
							/>
							{label}
						</span>
					</span>
				);
			})}
		</div>
	);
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
		const timer = window.setTimeout(() => {
			flag.current = false;
		}, REACTION_SHOW_MS);
		return () => window.clearTimeout(timer);
	}, [online]);
	return flag;
}
