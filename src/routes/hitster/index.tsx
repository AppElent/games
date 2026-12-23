import { createFileRoute, redirect } from "@tanstack/react-router";

/** The game's public page lives at /music-timeline, its name. */
export const Route = createFileRoute("/hitster/")({
	beforeLoad: () => {
		throw redirect({ to: "/music-timeline" });
	},
});
