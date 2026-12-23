import {
	REACTION_MAX_ON_SCREEN,
	REACTION_SHOW_MS,
} from "@arcadeclub/core/reactions";
import { useEffect, useRef, useState } from "react";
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
 * How much longer a reaction may stay on screen. A clock running behind the
 * server never stretches it past the full show time.
 */
function lifeLeft(row: ReactionRow, now: number) {
	return Math.min(REACTION_SHOW_MS, REACTION_SHOW_MS - (now - row.sentAt));
}

/**
 * The reactions to animate: each one once, when it first arrives. Rows already
 * there on the first answer (a reload, a TV that just opened) never play, nor
 * does a row whose time on screen has already run out (a reconnect that brings
 * back old reactions). A bubble leaves when its sender's two seconds are up.
 */
export function useArrivingReactions(rows: readonly ReactionRow[] | undefined) {
	const seen = useRef<Set<string> | null>(null);
	const [bubbles, setBubbles] = useState<Bubble[]>([]);
	const timers = useRef<number[]>([]);

	useEffect(() => {
		if (!rows) return;
		if (seen.current === null) {
			seen.current = new Set(rows.map((row) => row._id));
			return;
		}
		const known = seen.current;
		const now = Date.now();
		const unseen = rows.filter((row) => !known.has(row._id));
		for (const row of unseen) known.add(row._id);
		// Newest first from the server; play them in the order they were sent.
		const fresh = unseen
			.map((row) => ({ row, remaining: lifeLeft(row, now) }))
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
	}, [rows]);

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
