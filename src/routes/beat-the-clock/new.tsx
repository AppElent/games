import { createFileRoute } from "@tanstack/react-router";
import { ClockSetup } from "#/components/beat-the-clock/ClockSetup";
import { pageHead } from "#/lib/page-title";

export const Route = createFileRoute("/beat-the-clock/new")({
	component: ClockSetup,
	staticData: { fullscreen: true },
	head: ({ matches }) =>
		pageHead(matches, (m) => m.catalog["beat-the-clock"].title),
});
