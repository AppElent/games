import { useAuth } from "@clerk/react";
import { ConvexHttpClient } from "convex/browser";
import type { FunctionArgs } from "convex/server";
import { api } from "../../../convex/_generated/api";

/** The websocket can close before a pagehide mutation reaches Convex. */
export function usePagePause() {
	const { isSignedIn, getToken, sessionClaims } = useAuth();
	return async (args: FunctionArgs<typeof api.sudoku.setPaused>) => {
		// Use the same cached session token as ConvexProviderWithClerk.
		const auth = isSignedIn
			? await getToken(
					sessionClaims?.aud === "convex" ? {} : { template: "convex" },
				)
			: undefined;
		const client = new ConvexHttpClient(import.meta.env.VITE_CONVEX_URL, {
			auth: auth ?? undefined,
			fetch: (input, init) => fetch(input, { ...init, keepalive: true }),
		});
		return client.mutation(api.sudoku.setPaused, args, { skipQueue: true });
	};
}
