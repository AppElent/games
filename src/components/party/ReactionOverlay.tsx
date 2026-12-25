import type { AvatarChoice } from "@arcadeclub/core/avatars";
import {
	REACTION_MAX_ON_SCREEN,
	reactionShowMs,
} from "@arcadeclub/core/reactions";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { serverClock } from "#/lib/games/use-presence-now";
import { Avatar } from "../profile/Avatar";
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
 * there on the first answer (a reload, a TV that just opened) never play. Each
 * new row shows for what is left of its time by the server's clock
 * (`serverClock`, `reactionShowMs`), so a reconnect or a wake never replays old
 * reactions and a device clock that runs fast never hides live ones.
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
		const unseen = rows.filter((row) => !known.has(row._id));
		for (const row of unseen) known.add(row._id);
		const serverNow = serverClock.now();
		// Newest first from the server; play them in the order they were sent.
		const fresh = unseen
			.map((row) => ({ row, remaining: reactionShowMs(row.sentAt, serverNow) }))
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
 * screen readers: the rooms announce them in words. A room's layer is drawn on
 * `document.body`, so an ancestor with a filter or transform (the blurred
 * sticky tray) never becomes the fixed layer's box and clips the bubbles. Nothing renders
 * on the server or while no bubble shows.
 */
export function ReactionOverlay({
	bubbles,
	who,
	scale,
	clearOfJoinCard = false,
}: {
	bubbles: readonly Bubble[];
	/** The sender's name for their disc, and the label printed ("You" for oneself). */
	who: (
		participantId: string,
	) => AvatarChoice & { name: string; label: string };
	scale: "tv" | "room";
	/** The TV lobby: rise to the right of the join card, never over its QR code. */
	clearOfJoinCard?: boolean;
}) {
	if (bubbles.length === 0 || typeof document === "undefined") return null;
	const layer = (
		<div
			className="party-bubbles"
			data-scale={scale}
			data-clear={clearOfJoinCard ? "join-card" : undefined}
			aria-hidden="true"
		>
			{bubbles.map((bubble) => {
				const { name, label, avatar, hue } = who(bubble.participantId);
				return (
					<span
						key={bubble._id}
						className="party-bubble"
						data-testid="reaction-bubble"
						style={{ left: `${bubble.left}%` }}
					>
						<span className="party-bubble-emoji">{bubble.emoji}</span>
						<span className="party-bubble-name">
							<Avatar
								avatar={avatar}
								hue={hue}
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
	// The TV's layer stays inside `.tv-screen`, which sets its `--tv-u` size.
	return scale === "room" ? createPortal(layer, document.body) : layer;
}
