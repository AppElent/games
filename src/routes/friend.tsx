import {
	formatFriendCode,
	isFriendCode,
	normalizeFriendCode,
} from "@arcadeclub/core/friends";
import { Show } from "@clerk/react";
import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useConvexAuth, useMutation } from "convex/react";
import { useState } from "react";
import { authPageHref, returnTarget } from "#/lib/auth";
import { authConfig } from "#/lib/auth-config";
import { useErrorMessage } from "#/lib/games/errors";
import { useAccountName } from "#/lib/games/use-host-session";
import { fmt, useMessages } from "#/lib/i18n";
import { pageHead } from "#/lib/page-title";
import { api } from "../../convex/_generated/api";

export const Route = createFileRoute("/friend")({
	validateSearch: (search): { code?: string } =>
		typeof search.code === "string" && search.code ? { code: search.code } : {},
	component: FriendLinkPage,
	head: ({ matches }) => pageHead(matches, (m) => m.profile.friends.link.title),
});

/**
 * A friend link: signed in, it asks before sending the request, then says
 * how it went; signed out, it asks to sign in first and comes back here.
 */
function FriendLinkPage() {
	const copy = useMessages().profile.friends.link;
	const { code } = Route.useSearch();
	const here = useRouterState({ select: (state) => state.location.href });
	return (
		<main className="club-wrap max-w-lg py-10">
			<h1 className="club-title mb-6 text-3xl font-bold text-[var(--club-text)]">
				{copy.title}
			</h1>
			<Show when="signed-out">
				<a
					href={authPageHref(authConfig.paths.signIn, returnTarget(here))}
					className="inline-flex min-h-11 items-center rounded-full bg-[var(--club-cyan)] px-5 font-extrabold text-[var(--club-on-accent)] no-underline"
				>
					{copy.signIn}
				</a>
			</Show>
			<Show when="signed-in">
				<SendRequest code={code ?? ""} />
			</Show>
		</main>
	);
}

function SendRequest({ code }: { code: string }) {
	const copy = useMessages().profile.friends;
	const errorMessage = useErrorMessage();
	const { isAuthenticated } = useConvexAuth();
	const sendRequest = useMutation(api.friends.sendRequest);
	const displayName = useAccountName() ?? "";
	const valid = isFriendCode(code);
	// Null until the player chose to send: opening a link never sends it.
	const [message, setMessage] = useState<string | null>(null);
	const send = () => {
		setMessage(copy.link.sending);
		sendRequest({ code: normalizeFriendCode(code), displayName }).then(
			(outcome) =>
				setMessage(copy.link[outcome === "friends" ? "nowFriends" : outcome]),
			(caught) => setMessage(errorMessage(caught, copy.failed)),
		);
	};
	return (
		<div className="space-y-5">
			{!valid ? (
				<p role="status" className="text-lg text-[var(--club-text)]">
					{copy.link.invalid}
				</p>
			) : message === null ? (
				<p className="text-lg text-[var(--club-text)]">
					{fmt(copy.link.confirm, {
						code: formatFriendCode(code),
					})}
				</p>
			) : (
				<p role="status" className="text-lg text-[var(--club-text)]">
					{message}
				</p>
			)}
			<div className="flex flex-wrap gap-3">
				{valid && message === null ? (
					<button
						type="button"
						onClick={send}
						disabled={!isAuthenticated}
						className="inline-flex min-h-11 items-center rounded-full bg-[var(--club-cyan)] px-5 font-extrabold text-[var(--club-on-accent)] disabled:opacity-60"
					>
						{copy.link.send}
					</button>
				) : null}
				<Link
					to="/dashboard"
					className="club-btn-outline inline-flex min-h-11 items-center rounded-full px-5 font-bold text-[var(--club-text)] no-underline"
				>
					{copy.link.toFriends}
				</Link>
			</div>
		</div>
	);
}
