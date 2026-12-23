import { createFileRoute } from "@tanstack/react-router";
import { PartyLanding } from "#/components/party/PartyLanding";
import { pageHead } from "#/lib/page-title";

export const Route = createFileRoute("/beat-the-clock/")({
	component: () => <PartyLanding game="beat-the-clock" />,
	head: ({ matches }) =>
		pageHead(matches, (m) => m.catalog["beat-the-clock"].title),
});
