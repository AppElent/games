import { createFileRoute } from "@tanstack/react-router";
import { TvCodeEntry } from "#/components/party/tv/TvCodeEntry";
import { pageHead } from "#/lib/page-title";

export const Route = createFileRoute("/tv")({
	staticData: { fullscreen: true },
	component: TvCodeEntry,
	head: ({ matches }) => pageHead(matches, (m) => m.party.tv.title),
});
