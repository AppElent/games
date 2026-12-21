import { createFileRoute } from "@tanstack/react-router";
import { BackgammonLocalMatch } from "#/components/backgammon/BackgammonLocalMatch";
import { pageHead } from "#/lib/page-title";

function BackgammonComputerMatch() {
	return <BackgammonLocalMatch mode="computer" />;
}

export const Route = createFileRoute("/backgammon/computer")({
	component: BackgammonComputerMatch,
	staticData: { fullscreen: true },
	head: ({ matches }) => pageHead(matches, (m) => m.catalog.backgammon.title),
});
