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
	useRef,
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

/**
 * `convex/react-clerk`'s hook, plus a second try once the network is back.
 *
 * Convex gives up on auth after a token fetch comes back empty twice (as it
 * does offline, say after an offline start) and only asks again when this
 * hook hands it a new `fetchAccessToken`. So when the socket connects again
 * after an empty fetch, the hook makes a new one, and the signed-in player's
 * queries run as them again instead of as a guest.
 */
export function useConvexAuthFromClerk(source: ConnectionSource = convex) {
	const { isLoaded, isSignedIn, getToken, orgId, orgRole, sessionId } =
		useAuth();
	const [attempt, setAttempt] = useState(0);
	const tokenMissing = useRef(false);

	useEffect(() => {
		if (!isSignedIn) return;
		let connected = source.connectionState().isWebSocketConnected;
		return source.subscribeToConnectionState((state) => {
			const reconnected = !connected && state.isWebSocketConnected;
			connected = state.isWebSocketConnected;
			if (reconnected && tokenMissing.current) setAttempt((n) => n + 1);
		});
	}, [isSignedIn, source]);

	// A new function on each change makes Convex call setAuth again. Clerk's
	// Expo `getToken` is a new function every render, so it stays out.
	// biome-ignore lint/correctness/useExhaustiveDependencies: see above; `attempt` is the retry.
	const fetchAccessToken = useCallback(
		async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
			let token: string | null = null;
			try {
				token = await getToken({
					template: "convex",
					skipCache: forceRefreshToken,
				});
			} catch {}
			tokenMissing.current = !token;
			return token;
		},
		[orgId, orgRole, sessionId, attempt],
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
