import { createFileRoute } from "@tanstack/react-router";
import { TvScreen } from "#/components/party/tv/TvScreen";
import { pageHead } from "#/lib/page-title";

export const Route = createFileRoute("/room/$code/screen")({
	staticData: { fullscreen: true },
	component: RoomScreen,
	head: ({ matches }) => pageHead(matches, (m) => m.party.tv.eyebrow),
});

function RoomScreen() {
	const { code } = Route.useParams();
	return <TvScreen code={code} />;
}
