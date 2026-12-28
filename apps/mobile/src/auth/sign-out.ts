/**
 * Signing out that only counts once Clerk's server heard it.
 *
 * Clerk's own `signOut` swallows a network error: the phone looks signed out,
 * but the session stays on the server and in the client Clerk keeps on disk
 * (`__experimental_resourceCache`), so the next start, online or not, signs
 * the same account back in. So the sessions are removed on the server first,
 * and only then locally. If that request fails for want of a network, nothing
 * has changed and the account stays signed in.
 */
import { useClerk } from "@clerk/expo";
import { useCallback } from "react";

/** Signing out needs a connection; the account is still signed in. */
export class SignOutOfflineError extends Error {
	constructor() {
		super("Signing out needs a connection");
		this.name = "SignOutOfflineError";
	}
}

type SignOutClerk = {
	signOut: () => Promise<unknown>;
	client?: { removeSessions: () => Promise<unknown> } | null;
};

const isNetworkError = (error: unknown) =>
	(error as { code?: unknown } | null)?.code === "network_error";

/** Signs out, or throws `SignOutOfflineError` with nothing changed. */
export async function signOutOnServer(clerk: SignOutClerk) {
	try {
		await clerk.client?.removeSessions();
	} catch (error) {
		if (isNetworkError(error)) throw new SignOutOfflineError();
		throw error;
	}
	await clerk.signOut();
}

/** `signOutOnServer` for this Clerk. */
export function useSignOut() {
	const clerk = useClerk();
	return useCallback(() => signOutOnServer(clerk), [clerk]);
}
