import type { ReactNode } from "react";
import { QrSharePanel } from "#/components/games/QrSharePanel";
import { SeatBanner } from "#/components/games/SeatBanner";
import { useMessages } from "#/lib/i18n";
import type { InviteSession } from "../profile/InviteFriends";

/**
 * A room game's screen (bluff dice, signal words): the header panel with the
 * game name, session title, raw join code, status banner (a warning while the
 * lobby fills, success after) and error line, the game's own blocks below it,
 * and an aside with the invite QR and how to play. `panel` renders inside the
 * header panel; `children` follow it.
 */
export function RoomFrame({
	gameTitle,
	title,
	joinCode,
	status,
	inLobby,
	error,
	panel,
	children,
	joinUrl,
	howToPlay,
	session,
}: {
	gameTitle: string;
	title: string;
	joinCode?: string;
	status: string;
	inLobby: boolean;
	error: string;
	panel: ReactNode;
	children: ReactNode;
	joinUrl: string;
	howToPlay: { heading: string; steps: string[] };
	/** The room, for its host's "Invite a friend". */
	session?: InviteSession;
}) {
	const messages = useMessages();
	return (
		<div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
			<section className="space-y-4">
				<div className="club-panel rounded-lg p-5">
					<div className="flex flex-wrap items-start justify-between gap-4">
						<div>
							<p className="club-kicker mb-2">{gameTitle}</p>
							<h1 className="club-title text-3xl font-bold text-white">
								{title}
							</h1>
						</div>
						{joinCode ? (
							<span className="rounded-full border border-white/10 bg-white/10 px-3 py-1 text-sm font-bold tracking-widest text-white">
								{joinCode}
							</span>
						) : null}
					</div>
					<div className="mt-4">
						<SeatBanner tone={inLobby ? "warning" : "success"} label={status} />
					</div>
					{error ? <p className="mt-3 club-error">{error}</p> : null}
					{panel}
				</div>
				{children}
			</section>
			<aside className="space-y-4">
				<QrSharePanel
					label={messages.common.room.invitePlayers}
					url={joinUrl}
					inviteSession={session}
				/>
				<div className="club-panel rounded-lg p-4">
					<p className="club-kicker mb-2">{howToPlay.heading}</p>
					<ul className="space-y-1.5 text-sm text-slate-300">
						{howToPlay.steps.map((step) => (
							<li key={step}>{step}</li>
						))}
					</ul>
				</div>
			</aside>
		</div>
	);
}

/** Shown while the room's game state row does not exist yet. */
export function RoomLoading() {
	const { room } = useMessages().common;
	return (
		<div className="club-panel rounded-lg p-6 text-center">
			<p className="club-kicker mb-2">{room.loadingKicker}</p>
			<h2 className="club-title text-2xl font-bold text-white">
				{room.loadingHeading}
			</h2>
		</div>
	);
}

/** The host's start button at the foot of the header panel, in the lobby. */
export function RoomStartButton({
	label,
	onClick,
}: {
	label: string;
	/** Unset while this tab holds no seat. */
	onClick?: () => void;
}) {
	return (
		<button
			type="button"
			className="mt-4 min-h-11 w-full rounded-md bg-white px-5 py-2.5 font-bold text-slate-950"
			onClick={onClick}
		>
			{label}
		</button>
	);
}

/** The host's play-again button once the game is over. */
export function RoomPlayAgain({
	label,
	onClick,
}: {
	label: string;
	/** Unset while this tab holds no seat. */
	onClick?: () => void;
}) {
	return (
		<div className="flex justify-center">
			<button
				type="button"
				className="rounded-md bg-white px-5 py-2.5 font-bold text-slate-950"
				onClick={onClick}
			>
				{label}
			</button>
		</div>
	);
}
