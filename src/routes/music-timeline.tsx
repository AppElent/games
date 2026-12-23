import { createFileRoute } from "@tanstack/react-router";
import { PartyLanding } from "#/components/party/PartyLanding";
import { pageHead } from "#/lib/page-title";

export const Route = createFileRoute("/music-timeline")({
	component: () => <PartyLanding game="hitster" />,
	head: ({ matches }) => pageHead(matches, (m) => m.catalog.hitster.title),
});
