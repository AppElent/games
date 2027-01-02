/**
 * The TV screen's shared pieces: header, frame (reconnecting strip, reactions,
 * corner code), lobby, and the closed and loading screens. Everything here is
 * read-only: the TV holds no seat and sends nothing.
 */

import type { AvatarChoice } from "@arcadeclub/core/avatars";
import { gameArt, type IllustratedGame } from "@arcadeclub/core/game-art";
import { fmt } from "@arcadeclub/core/i18n/format";
import { siteAddress, tvName } from "@arcadeclub/core/reactions";
import { formatJoinCode } from "@arcadeclub/core/sessions";
import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { Clock } from "lucide-react";
import QRCode from "qrcode";
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { sessionInviteUrl } from "#/lib/games/invite";
import { useClockSampling } from "#/lib/games/use-clock-sampling";
import { useReconnecting } from "#/lib/games/use-reconnecting";
import { plural, useI18n, useMessages } from "#/lib/i18n";
import { useSiteOrigin } from "#/lib/site-origin";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Avatar } from "../../profile/Avatar";
import { ReactionOverlay, useArrivingReactions } from "../ReactionOverlay";
import "../party.css";

export type TvParticipant = AvatarChoice & {
	_id: string;
	displayName: string;
	role: string;
	kickedAt?: number;
};

/** The players a TV shows: no watchers, no one the host removed. */
export function tvPlayers<P extends TvParticipant>(participants: readonly P[]) {
	return participants.filter((p) => p.role !== "watcher" && !p.kickedAt);
}

/** A participant's name as the TV prints it, "" for an unknown id. */
export function tvNameOf(
	participants: readonly TvParticipant[],
	id: string | undefined,
) {
	const name = participants.find((p) => p._id === id)?.displayName;
	return name ? tvName(name) : "";
}

/** The TV unit times n, for inline sizes. */
export const tvSize = (n: number) => `calc(var(--tv-u) * ${n})`;

export function TvHeader() {
	const copy = useMessages().party.tv;
	return (
		<header className="tv-head">
			<span className="tv-title">Arcade Club</span>
			<span className="tv-caption tv-muted">{copy.eyebrow}</span>
		</header>
	);
}

export function TvArt({ game, size }: { game: IllustratedGame; size: number }) {
	return (
		<span
			aria-hidden="true"
			className="flex shrink-0 items-center justify-center overflow-hidden"
			style={{
				width: tvSize(size),
				height: tvSize(size),
				borderRadius: tvSize(size / 4),
				background: "color-mix(in srgb, var(--tv-hue) 16%, transparent)",
			}}
		>
			<img
				alt=""
				style={{ width: "72%", height: "72%" }}
				src={`data:image/svg+xml,${encodeURIComponent(gameArt[game])}`}
			/>
		</span>
	);
}

/**
 * Every TV screen of a room: its hue, a "Reconnecting…" strip while the
 * connection is down (the last picture stays, faded), the reactions rising
 * over it, and the room code in a corner. In the lobby the code and QR card
 * stand in for the corner code, and the reactions rise to its right, so a
 * friend can always scan the code mid-celebration (APP-2077).
 */
export function TvFrame({
	sessionId,
	joinCode,
	participants,
	hue,
	lobby = false,
	children,
}: {
	sessionId: Id<"gameSessions">;
	joinCode?: string;
	participants: readonly TvParticipant[];
	hue: "pink" | "amber";
	/** The lobby shows the join card: no corner code, and reactions keep clear of it. */
	lobby?: boolean;
	children: ReactNode;
}) {
	const copy = useMessages().party.tv;
	const down = useReconnecting();
	// The TV holds no seat: its clock, which ages the reactions, asks the server.
	useClockSampling(true);
	const rows = useQuery(api.reactions.recent, { sessionId });
	const bubbles = useArrivingReactions(rows);
	const code = joinCode ? formatJoinCode(joinCode) : "";
	const who = (id: string) => {
		const player = participants.find((p) => p._id === id);
		const name = player?.displayName ?? "";
		return {
			name,
			label: tvName(name),
			avatar: player?.avatar,
			hue: player?.hue,
		};
	};
	return (
		<main
			className="tv-screen"
			style={{ "--tv-hue": `var(--club-${hue})` } as CSSProperties}
		>
			{down ? (
				<p role="status" className="tv-strip tv-body">
					<span className="tv-spinner" />
					{fmt(copy.reconnecting, { code })}
				</p>
			) : null}
			<div
				className="flex flex-1 flex-col gap-[calc(var(--tv-u)*1)]"
				style={{ opacity: down ? 0.45 : 1 }}
			>
				{children}
			</div>
			{!lobby && code ? (
				<span className="tv-corner tv-caption tv-muted tv-num">{code}</span>
			) : null}
			<ReactionOverlay
				bubbles={bubbles}
				who={who}
				scale="tv"
				clearOfJoinCard={lobby}
			/>
		</main>
	);
}

export function TvAvatar({
	player,
	size,
	ring,
}: {
	player: TvParticipant | undefined;
	size: string;
	ring?: boolean;
}) {
	return (
		<span
			className="shrink-0 rounded-full"
			style={{
				boxShadow: ring
					? "0 0 0 3px var(--club-bg), 0 0 0 6px var(--tv-hue, var(--club-cyan))"
					: undefined,
			}}
		>
			<Avatar
				name={player?.displayName ?? ""}
				avatar={player?.avatar}
				hue={player?.hue}
				size={size}
			/>
		</span>
	);
}
/** A player's disc and name, as the lobby and standings print them. */
export function TvPlayer({
	player,
	name,
	size,
	ring,
	className = "tv-body",
}: {
	player: TvParticipant | undefined;
	name: string;
	size: number;
	ring?: boolean;
	className?: string;
}) {
	return (
		<span
			className={`flex min-w-0 items-center ${className}`}
			style={{ gap: tvSize(0.55) }}
		>
			<TvAvatar player={player} size={tvSize(size)} ring={ring} />
			<span className="truncate">{name}</span>
		</span>
	);
}

/** The QR code that joins the room, as the room's own QR panel builds it. */
function JoinQr({
	session,
}: {
	session: { shareToken?: string; joinCode?: string };
}) {
	const copy = useMessages().common.qrShare;
	const [src, setSrc] = useState("");
	const url = sessionInviteUrl(session);
	useEffect(() => {
		if (!url) return;
		let active = true;
		void QRCode.toDataURL(url, {
			margin: 1,
			width: 520,
			color: { dark: "#0f172a", light: "#f8fafc" },
		}).then((next) => {
			if (active) setSrc(next);
		});
		return () => {
			active = false;
		};
	}, [url]);
	return (
		<span
			className="flex shrink-0 items-center justify-center bg-[#f8fafc]"
			style={{
				width: tvSize(8.1),
				height: tvSize(8.1),
				borderRadius: tvSize(0.75),
				padding: tvSize(0.5),
			}}
		>
			{src ? (
				<img src={src} alt={copy.qrAlt} className="h-full w-full" />
			) : null}
		</span>
	);
}

/** The lobby: the code and QR to join, who is in, and who starts. */
export function TvLobby({
	game,
	kicker,
	title,
	session,
	hostName,
	playerCount,
	wakeRefused,
	children,
}: {
	game: IllustratedGame;
	kicker: string;
	title: string;
	session: { shareToken?: string; joinCode?: string };
	hostName: string;
	playerCount: number;
	wakeRefused: boolean;
	/** The roster: players, or teams. */
	children: ReactNode;
}) {
	const { locale, messages } = useI18n();
	const copy = messages.party.tv;
	const joinAddress = siteAddress(useSiteOrigin(), "/join");
	// The address stays on one line, so a friend can read it off the TV.
	const [scanBefore, scanAfter = ""] = copy.scanOrType.split("{address}");
	return (
		<>
			<header className="tv-head">
				<span className="flex items-center" style={{ gap: tvSize(0.6) }}>
					<TvArt game={game} size={2.75} />
					<span className="flex flex-col" style={{ gap: tvSize(0.2) }}>
						<span className="tv-kicker">{kicker}</span>
						<span className="tv-title">{title}</span>
					</span>
				</span>
				{hostName ? (
					<span className="tv-caption tv-muted">
						{fmt(copy.host, { name: hostName })}
					</span>
				) : null}
			</header>
			<div
				className="grid flex-1 items-center"
				style={{
					gridTemplateColumns: `${tvSize(21.9)} 1fr`,
					gap: tvSize(2.25),
				}}
			>
				<section
					className="tv-card flex flex-col items-start"
					style={{ gap: tvSize(0.75) }}
				>
					<span className="tv-body tv-muted">{copy.joinOnPhone}</span>
					<span className="tv-code">
						{session.joinCode ? formatJoinCode(session.joinCode) : ""}
					</span>
					<span className="flex items-center" style={{ gap: tvSize(0.875) }}>
						<JoinQr session={session} />
						<span className="tv-caption tv-muted">
							{scanBefore}
							<span className="whitespace-nowrap font-extrabold text-[var(--club-text)]">
								{joinAddress}
							</span>
							{scanAfter}
						</span>
					</span>
				</section>
				<section
					className="flex min-w-0 flex-col"
					style={{ gap: tvSize(0.875) }}
				>
					<h2 className="tv-title">
						{plural(locale, playerCount, messages.party.web.players)}
					</h2>
					{children}
					<p
						className="tv-body tv-muted tv-lobby-wait flex items-center"
						style={{ gap: tvSize(0.45), marginTop: tvSize(0.4) }}
					>
						<Clock
							aria-hidden="true"
							style={{ width: tvSize(1.05), height: tvSize(1.05) }}
						/>
						{fmt(copy.waitingForHost, { name: hostName })}
					</p>
					{wakeRefused ? (
						<p className="tv-caption tv-muted">{copy.wakeLockOff}</p>
					) : null}
				</section>
			</div>
		</>
	);
}

/** A grid of players with their discs; two columns, so a 20-character name fits whole. */
export function TvRoster({ players }: { players: readonly TvParticipant[] }) {
	return (
		<ul
			className="grid grid-cols-2"
			style={{ gap: `${tvSize(0.875)} ${tvSize(0.75)}` }}
		>
			{players.map((player) => (
				<li key={player._id} className="min-w-0">
					<TvPlayer
						player={player}
						name={tvName(player.displayName)}
						size={2.75}
					/>
				</li>
			))}
		</ul>
	);
}

export function TvLoading({ code }: { code: string }) {
	const copy = useMessages().party.tv;
	return (
		<main className="tv-screen">
			<TvHeader />
			<p
				role="status"
				className="tv-body flex flex-1 items-center justify-center gap-[calc(var(--tv-u)*0.5)]"
			>
				<span className="tv-spinner text-[var(--club-cyan)]" />
				{fmt(copy.connecting, { code: formatJoinCode(code) })}
			</p>
		</main>
	);
}

/** A cancelled room, or a code with no room: back to /tv. */
export function TvClosed() {
	const copy = useMessages().party.tv;
	return (
		<main className="tv-screen">
			<TvHeader />
			<div className="flex flex-1 flex-col items-center justify-center gap-[calc(var(--tv-u)*1.1)] text-center">
				<h1 className="tv-display">{copy.roomClosed}</h1>
				<Link
					to="/tv"
					className="tv-body inline-flex items-center rounded-full bg-[var(--club-cyan)] font-extrabold text-[var(--club-on-accent)] no-underline"
					style={{ minHeight: tvSize(2.25), padding: `0 ${tvSize(1.1)}` }}
				>
					{copy.backToCode}
				</Link>
			</div>
		</main>
	);
}
