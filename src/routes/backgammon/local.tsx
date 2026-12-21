import { createFileRoute } from "@tanstack/react-router";
import { BackgammonLocalMatch } from "#/components/backgammon/BackgammonLocalMatch";
import { pageHead } from "#/lib/page-title";

export const Route = createFileRoute("/backgammon/local")({
	component: BackgammonLocalMatch,
	staticData: { fullscreen: true },
	head: ({ matches }) => pageHead(matches, (m) => m.catalog.backgammon.title),
});
