/**
 * The signed-in player's friends, requests and code (`friends.overview`),
 * once Convex holds their token; `undefined` while loading or for a guest.
 */
import { api } from "../../convex/api";
import { useQuery } from "../../convex/query-cache";
import { useBackendAuthReady } from "../sessions/use-backend-auth-ready";

export function useFriendsOverview() {
	const { ready } = useBackendAuthReady();
	return useQuery(api.friends.overview, ready ? {} : "skip") ?? undefined;
}

/**
 * Friends' open rooms by player id (`friends.rooms`), apart from the
 * overview so friends' heartbeats re-run only this; `undefined` while
 * loading or for a guest.
 */
export function useFriendRooms() {
	const { ready } = useBackendAuthReady();
	return useQuery(api.friends.rooms, ready ? {} : "skip") ?? undefined;
}
