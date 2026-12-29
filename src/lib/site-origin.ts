import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * This page's origin, so printed addresses name the environment the page runs
 * in (production, staging, a preview, local dev). Empty while rendering on the
 * server; the client fills it in as it hydrates, without a mismatch.
 */
export function useSiteOrigin() {
	return useSyncExternalStore(
		subscribe,
		() => window.location.origin,
		() => "",
	);
}
