/**
 * Picks up the session Clerk's first answer brings after an offline start.
 *
 * A phone that starts offline with nothing in Clerk's resource cache (the
 * first start of a build that keeps it) loads as signed out. Clerk retries
 * in the background, and once the network answers its client holds the
 * session again, but Clerk only refreshes a session it already had, so the
 * app would stay signed out until the next start. This activates the session
 * the server says is the client's last.
 *
 * Only after a degraded (cached) start, and never for a session an in-app
 * sign-in or sign-up just made: their own flow activates it.
 */
import { useClerk } from "@clerk/expo";
import { useEffect } from "react";

type AdoptClerk = {
	status: string;
	session?: unknown;
	setActive: (params: { session: string }) => Promise<unknown>;
	addListener: (
		listener: (resources: { client?: RestoredClient | null }) => void,
	) => () => void;
};

type RestoredClient = {
	lastActiveSessionId: string | null;
	signedInSessions: { id: string }[];
	signIn?: { status: string | null } | null;
	signUp?: { status: string | null } | null;
};

/** The session to activate for `client`, or `null` to leave it be. */
export function sessionToAdopt(
	clerk: Pick<AdoptClerk, "status" | "session">,
	client: RestoredClient | null | undefined,
): string | null {
	if (clerk.status !== "degraded" || clerk.session || !client) return null;
	if (client.signIn?.status || client.signUp?.status) return null;
	const id = client.lastActiveSessionId;
	return id && client.signedInSessions.some((s) => s.id === id) ? id : null;
}

export function adoptRestoredSessions(clerk: AdoptClerk) {
	let adopting: string | null = null;
	return clerk.addListener(({ client }) => {
		const id = sessionToAdopt(clerk, client);
		if (!id || id === adopting) return;
		adopting = id;
		clerk.setActive({ session: id }).catch(() => {
			adopting = null;
		});
	});
}

export function useAdoptRestoredSession() {
	const clerk = useClerk();
	useEffect(() => adoptRestoredSessions(clerk), [clerk]);
}
