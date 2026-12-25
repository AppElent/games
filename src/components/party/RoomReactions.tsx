import type { AvatarChoice } from "@arcadeclub/core/avatars";
import { fmt } from "@arcadeclub/core/i18n/format";
import {
	REACTION_COOLDOWN_MS,
	REACTION_EMOJI,
	type ReactionEmoji,
} from "@arcadeclub/core/reactions";
import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { useClockSampling } from "#/lib/games/use-clock-sampling";
import { useGameAction } from "#/lib/games/use-game-action";
import type { SeatArgs } from "#/lib/games/use-seat-action";
import { useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { ReactionOverlay, useArrivingReactions } from "./ReactionOverlay";

/** A screen reader hears at most one reaction per this long. */
const ANNOUNCE_EVERY_MS = 5_000;

type Player = AvatarChoice & { _id: string; displayName: string };

/**
 * A web party room's reactions: the tray of five, the bubbles everyone sends,
 * and a polite announcement of them. `secret` disables the tray while this
 * player sees something the room cannot (the server refuses it anyway).
 */
export function RoomReactions({
	sessionId,
	seat,
	participants,
	secret,
}: {
	sessionId: Id<"gameSessions">;
	seat: SeatArgs | undefined;
	participants: readonly Player[];
	secret: boolean;
}) {
	const messages = useMessages();
	const copy = messages.party.reactions;
	const send = useMutation(api.reactions.send);
	const rows = useQuery(api.reactions.recent, { sessionId });
	const bubbles = useArrivingReactions(rows);
	// Reactions are aged by the server's clock; keep it true here.
	useClockSampling(true);
	const { error, run } = useGameAction();
	const [cooling, setCooling] = useState(false);
	const [announcement, setAnnouncement] = useState("");
	const lastAnnounced = useRef(0);
	const announced = useRef(new Set<string>());

	const who = (id: string) => {
		const player = participants.find((p) => p._id === id);
		const name = player?.displayName ?? "";
		return {
			name,
			avatar: player?.avatar,
			hue: player?.hue,
			label: id === seat?.participantId ? copy.you : name,
		};
	};
	// Announce the newest arrival, unless one was announced in the last 5 s.
	const newest = bubbles.at(-1);
	// biome-ignore lint/correctness/useExhaustiveDependencies: only a new arrival announces
	useEffect(() => {
		if (!newest || announced.current.has(newest._id)) return;
		announced.current.add(newest._id);
		const now = Date.now();
		if (now - lastAnnounced.current < ANNOUNCE_EVERY_MS) return;
		lastAnnounced.current = now;
		setAnnouncement(
			fmt(copy.reacted, {
				name: who(newest.participantId).label,
				emoji: newest.emoji,
			}),
		);
	}, [newest?._id]);

	useEffect(() => {
		if (!cooling) return;
		const timer = window.setTimeout(
			() => setCooling(false),
			REACTION_COOLDOWN_MS,
		);
		return () => window.clearTimeout(timer);
	}, [cooling]);

	const react = (emoji: ReactionEmoji) => {
		if (!seat) return;
		setCooling(true);
		void run(
			() => send({ ...seat, emoji }),
			messages.games.beatTheClock.session.actionError,
		);
	};
	const disabled = !seat || secret || cooling;

	return (
		<>
			<ReactionOverlay bubbles={bubbles} who={who} scale="room" />
			<div className="flex flex-col items-center gap-1">
				<fieldset
					aria-label={copy.tray}
					aria-describedby={secret ? `${sessionId}-react-secret` : undefined}
					className="flex justify-center gap-2"
				>
					{REACTION_EMOJI.map((emoji) => (
						<button
							key={emoji}
							type="button"
							disabled={disabled}
							aria-label={fmt(copy.send, { emoji })}
							onClick={() => react(emoji)}
							className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--club-line)] bg-[var(--club-panel-strong)] text-2xl transition disabled:cursor-not-allowed disabled:opacity-45"
						>
							{emoji}
						</button>
					))}
				</fieldset>
				{secret ? (
					<p
						id={`${sessionId}-react-secret`}
						className="text-center text-sm text-[var(--club-muted)]"
					>
						{copy.secret}
					</p>
				) : null}
				{error ? <p className="club-error">{error}</p> : null}
				<p role="status" aria-live="polite" className="sr-only">
					{announcement}
				</p>
			</div>
		</>
	);
}
