/** The phone as a second client of the web app's Convex deployment. */
import { reportConvexCallFailures } from "@arcadeclub/core/convex-failures";
import { useAuth } from "@clerk/expo";
import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";
import { getFunctionName } from "convex/server";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import { env } from "../env";
import { reportConvexCallFailure } from "../observability/report";

const CONVEX_URL = env.convexUrl;

if (!CONVEX_URL) {
	throw new Error(
		"EXPO_PUBLIC_CONVEX_URL is not set. Add it to apps/mobile/.env.local (see .env.example).",
	);
}

/**
 * The client logs every failed call with console.error, which in development
 * opens the red overlay. A keyed game error (a wrong room code, an illegal
 * move) is expected and already shown to the player, so it is a warning.
 */
const logger = {
	logVerbose: () => {},
	log: console.log,
	warn: console.warn,
	error: (...args: unknown[]) =>
		(String(args[0]).includes("ConvexError") ? console.warn : console.error)(
			...args,
		),
};

// unsavedChangesWarning installs a beforeunload handler via `window`, which
// does not exist on this runtime.
const convex = new ConvexReactClient(CONVEX_URL, {
	unsavedChangesWarning: false,
	logger,
});
// A failed call the UI catches and only shows still reaches Sentry (APP-1055).
reportConvexCallFailures(convex, {
	functionName: getFunctionName,
	report: reportConvexCallFailure,
});

export function AppConvexProvider({ children }: { children: ReactNode }) {
	return (
		<ConvexProviderWithAuth client={convex} useAuth={useConvexAuthFromClerk}>
			{children}
		</ConvexProviderWithAuth>
	);
}

type ConnectionSource = Pick<
	ConvexReactClient,
	"connectionState" | "subscribeToConnectionState"
>;

/** Waits between tries while the socket is up but Clerk gave no token. */
export const TOKEN_RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000, 60_000];

/**
 * `convex/react-clerk`'s hook, plus more tries once the network is back.
 *
 * Convex gives up on auth after a token fetch comes back empty twice (as it
 * does offline, say after an offline start) and only asks again when this
 * hook hands it a new `fetchAccessToken`. So after an empty fetch the hook
 * makes a new one each time the socket connects again, and, while it is
 * connected, a few more times with growing waits, in case Clerk answers later
 * than Convex. The signed-in player's queries then run as them again instead
 * of as a guest.
 */
export function useConvexAuthFromClerk(source: ConnectionSource = convex) {
	const {
		isLoaded,
		isSignedIn,
		getToken,
		orgId,
		orgRole,
		sessionId,
		sessionClaims,
	} = useAuth();
	const usesConvexAudience = sessionClaims?.aud === "convex";
	const [tokenMissing, setTokenMissing] = useState(false);
	// `attempt` makes a new fetchAccessToken; `timed` counts the waited tries
	// since the socket last connected.
	const [retry, setRetry] = useState({ attempt: 0, timed: 0 });

	useEffect(() => {
		if (!isSignedIn || !tokenMissing) return;
		let connected = source.connectionState().isWebSocketConnected;
		const delay = TOKEN_RETRY_DELAYS_MS[retry.timed];
		let timer: ReturnType<typeof setTimeout> | undefined;
		const wait = () => {
			if (!connected || delay === undefined) return;
			timer = setTimeout(
				() => setRetry((r) => ({ attempt: r.attempt + 1, timed: r.timed + 1 })),
				delay,
			);
		};
		wait();
		const unsubscribe = source.subscribeToConnectionState((state) => {
			const reconnected = !connected && state.isWebSocketConnected;
			connected = state.isWebSocketConnected;
			if (!connected) clearTimeout(timer);
			if (reconnected) setRetry((r) => ({ attempt: r.attempt + 1, timed: 0 }));
		});
		return () => {
			clearTimeout(timer);
			unsubscribe();
		};
	}, [isSignedIn, tokenMissing, retry, source]);

	// A new function on each change makes Convex call setAuth again. Clerk's
	// Expo `getToken` is a new function every render, so it stays out.
	// biome-ignore lint/correctness/useExhaustiveDependencies: see above; `retry.attempt` is the retry.
	const fetchAccessToken = useCallback(
		async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
			let token: string | null = null;
			try {
				token = await getToken(
					usesConvexAudience
						? { skipCache: forceRefreshToken }
						: { template: "convex", skipCache: forceRefreshToken },
				);
			} catch {}
			setTokenMissing(!token);
			// A token resets the waits for the next time one is missing.
			if (token) setRetry((r) => (r.timed ? { ...r, timed: 0 } : r));
			return token;
		},
		[orgId, orgRole, sessionId, usesConvexAudience, retry.attempt],
	);

	return useMemo(
		() => ({
			isLoading: !isLoaded,
			isAuthenticated: isSignedIn ?? false,
			fetchAccessToken,
		}),
		[isLoaded, isSignedIn, fetchAccessToken],
	);
}
