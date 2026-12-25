import * as Sentry from "@sentry/react";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { parseSearch, stringifySearch } from "./lib/search-params";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
	const router = createTanStackRouter({
		routeTree,
		scrollRestoration: true,
		defaultPreload: "intent",
		defaultPreloadStaleTime: 0,
		parseSearch,
		stringifySearch,
	});

	if (!router.isServer) {
		// The route template (`/hitster/$sessionId`), never the ids in it.
		const tagScreen = () => {
			Sentry.setTag("screen", router.state.matches.at(-1)?.routeId || "/");
		};
		router.subscribe("onResolved", tagScreen);
		tagScreen();
	}

	return router;
}

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
