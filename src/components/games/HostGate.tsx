import type { GameType } from "@arcadeclub/core/games";
import { Show } from "@clerk/react";
import { useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { authPageHref, returnTarget } from "#/lib/auth";
import { authConfig } from "#/lib/auth-config";
import { useGuestHosting } from "#/lib/games/use-guest-hosting";
import { useMessages } from "#/lib/i18n";

/**
 * Hosting a multiplayer session requires an account (guests can still join),
 * except a `game` guests may host (APP-1285) while the hourly cap has room.
 * Renders children for signed-in users and allowed guests; other guests get a
 * sign-in prompt instead, which brings them back to this page afterwards.
 */
export function HostGate({
	children,
	game,
}: {
	children: ReactNode;
	game?: GameType;
}) {
	return (
		<>
			<Show when="signed-in">{children}</Show>
			<Show when="signed-out">
				<GuestGate game={game}>{children}</GuestGate>
			</Show>
		</>
	);
}

function GuestGate({
	children,
	game,
}: {
	children: ReactNode;
	game?: GameType;
}) {
	const messages = useMessages();
	const here = useRouterState({ select: (s) => s.location.href });
	const guests = useGuestHosting(game, false);
	if (guests === "open" || guests === "loading") {
		return children;
	}
	const gate = messages.common.hostGate;
	const full = guests === "full";
	return (
		<div className="club-panel max-w-xl rounded-lg p-6">
			<h2 className="club-title mb-2 text-xl font-bold text-[var(--club-text)]">
				{full ? gate.fullHeading : gate.heading}
			</h2>
			<p className="mb-5 text-sm text-[var(--club-muted)]">
				{full ? gate.fullBody : gate.body}
			</p>
			<a
				href={authPageHref(authConfig.paths.signIn, returnTarget(here))}
				className="inline-flex min-h-11 items-center rounded-md bg-cyan-300 px-5 py-2.5 font-bold text-slate-950 no-underline hover:bg-cyan-200"
			>
				{gate.signIn}
			</a>
		</div>
	);
}
