/**
 * The signed-in player's friends, requests and code (`friends.list`),
 * once Convex holds their token; `undefined` while loading or for a guest.
 */
import { api } from "../../convex/api";
import { useQuery } from "../../convex/query-cache";
import { useBackendAuthReady } from "../sessions/use-backend-auth-ready";

export function useFriendsOverview() {
	const { ready } = useBackendAuthReady();
	return useQuery(api.friends.list, ready ? {} : "skip") ?? undefined;
}

/**
 * Friends' open rooms and turns by player id (`friends.live`), apart from
 * the list so friends' heartbeats re-run only this; `undefined` while
 * loading or for a guest.
 */
export function useFriendsLive() {
	const { ready } = useBackendAuthReady();
	return useQuery(api.friends.live, ready ? {} : "skip") ?? undefined;
}
