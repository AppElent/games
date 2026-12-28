/**
 * Signing out that only counts once Clerk's server heard it.
 *
 * Clerk swallows a network error while signing out: the phone looks signed
 * out, but the session stays on the server and in the client Clerk keeps on
 * disk (`__experimental_resourceCache`), so the next start, online or not,
 * signs the same account back in. Offline, sign-out is therefore refused, and
 * a sign-out whose request was lost on the way puts the session back.
 */
import { useClerk } from "@clerk/expo";
import { useConvex } from "convex/react";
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
	setActive: (params: { session: string }) => Promise<unknown>;
	client?: { signedInSessions: { id: string }[] } | null;
};

/**
 * Signs out when `online`, or throws `SignOutOfflineError`, still signed in.
 * `online` is Convex's socket: the phone has one network, so it stands in
 * for Clerk's.
 */
export async function signOutWhenOnline(clerk: SignOutClerk, online: boolean) {
	if (!online) throw new SignOutOfflineError();
	await clerk.signOut();
	const kept = clerk.client?.signedInSessions[0];
	if (!kept) return;
	// The request never arrived: the server still has the session.
	await clerk.setActive({ session: kept.id });
	throw new SignOutOfflineError();
}

/** `signOutWhenOnline` for this Clerk and Convex. */
export function useSignOut() {
	const clerk = useClerk();
	const convex = useConvex();
	return useCallback(
		() =>
			signOutWhenOnline(clerk, convex.connectionState().isWebSocketConnected),
		[clerk, convex],
	);
}
