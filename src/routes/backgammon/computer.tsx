import { createFileRoute } from "@tanstack/react-router";
import { BackgammonLocalMatch } from "#/components/backgammon/BackgammonLocalMatch";

function BackgammonComputerMatch() {
	return <BackgammonLocalMatch mode="computer" />;
}

export const Route = createFileRoute("/backgammon/computer")({
	component: BackgammonComputerMatch,
	staticData: { fullscreen: true },
});
