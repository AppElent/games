import type { LocalGuestIdentity } from "@arcadeclub/core/sessions";
import { useRouterState } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { authPageHref, returnTarget } from "#/lib/auth";
import { authConfig } from "#/lib/auth-config";
import { getOrCreateGuestIdentity } from "#/lib/games/sessions";
import { useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";
import { ProfileCard } from "./ProfileCard";

/**
 * A guest's My games: the avatar other players see, kept by this browser's
 * guest id and moved to the account on sign-in, then why to sign in.
 */
export function GuestProfile() {
	const messages = useMessages();
	const me = messages.profile.me;
	const here = useRouterState({ select: (s) => s.location.href });
	// Read after mount, so server and client render the same markup.
	const [guest, setGuest] = useState<LocalGuestIdentity>();
	useEffect(() => setGuest(getOrCreateGuestIdentity()), []);
	const choice = useQuery(
		api.profile.get,
		guest ? { guestId: guest.id } : "skip",
	);
	return (
		<div className="max-w-xl space-y-6">
			{guest && choice ? (
				<ProfileCard
					name={guest.displayName}
					subtitle={me.guestHere}
					avatar={choice.avatar}
					hue={choice.hue}
					guestId={guest.id}
				/>
			) : (
				<p className="text-[var(--club-muted)]">{messages.profile.loading}</p>
			)}
			<section className="club-panel space-y-3 rounded-2xl p-5">
				<h2 className="club-panel-heading">{me.guestTitle}</h2>
				<p className="text-[var(--club-muted)]">{me.guestBody}</p>
				<div className="flex flex-wrap gap-3">
					<a
						href={authPageHref(authConfig.paths.signIn, returnTarget(here))}
						className="inline-flex min-h-11 items-center rounded-md bg-cyan-300 px-4 text-sm font-bold text-slate-950 no-underline hover:bg-cyan-200"
					>
						{me.signIn}
					</a>
					<a
						href={authPageHref(authConfig.paths.signUp, returnTarget(here))}
						className="inline-flex min-h-11 items-center rounded-md club-btn-outline px-4 text-sm font-bold text-[var(--club-text)] no-underline"
					>
						{me.createAccount}
					</a>
				</div>
			</section>
		</div>
	);
}
