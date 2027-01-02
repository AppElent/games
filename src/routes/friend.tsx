import { Show } from "@clerk/react";
import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { FriendLinkRequest } from "#/components/profile/FriendLinkRequest";
import { authPageHref, returnTarget } from "#/lib/auth";
import { authConfig } from "#/lib/auth-config";
import { useMessages } from "#/lib/i18n";
import { pageHead } from "#/lib/page-title";

export const Route = createFileRoute("/friend")({
	validateSearch: (search): { code?: string; from?: string } => ({
		...(typeof search.code === "string" && search.code
			? { code: search.code }
			: {}),
		...(typeof search.from === "string" && search.from
			? { from: search.from }
			: {}),
	}),
	component: FriendLinkPage,
	head: ({ matches }) => pageHead(matches, (m) => m.profile.friends.link.title),
});

/**
 * A friend link: signed in, it shows who sent it and asks before sending
 * the request, then says how it went; signed out, it asks to sign in first
 * and comes back here.
 */
function FriendLinkPage() {
	const copy = useMessages().profile.friends.link;
	const { code, from } = Route.useSearch();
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
				<FriendLinkRequest code={code ?? ""} from={from} />
			</Show>
		</main>
	);
}
