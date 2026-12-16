import { fireEvent, screen } from "@testing-library/react-native";
import { Linking } from "react-native";
import { renderScreen } from "../../../../test/render-screen";
import { DjPanel } from "./dj-panel";
import type { HitsterBundle, HitsterState } from "./room-view";

const bundle = {
	hostPlayback: {
		title: "Billie Jean",
		artistNames: ["Michael Jackson"],
		spotifyUrl: "https://open.spotify.com/track/one",
		appleMusicUrl: "https://music.apple.com/song/1",
	},
} as HitsterBundle;
const state = {
	phase: "nowPlaying",
	pendingGuess: null,
	stealClaims: [],
} as unknown as HitsterState;

it("keeps title and artist hidden until the DJ asks, and opens the exact track", async () => {
	const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
	await renderScreen(
		<DjPanel
			bundle={bundle}
			state={state}
			busy={false}
			onReveal={jest.fn()}
			onNextRound={jest.fn()}
		/>,
	);

	await fireEvent.press(screen.getByTestId("hitster-spotify"));
	await fireEvent.press(screen.getByTestId("hitster-apple-music"));
	expect(openURL.mock.calls).toEqual([
		["https://open.spotify.com/track/one"],
		["https://music.apple.com/song/1"],
	]);
	expect(screen.queryByText("Billie Jean")).toBeNull();
	expect(screen.queryByText("Michael Jackson")).toBeNull();

	await fireEvent.press(screen.getByTestId("hitster-show-track"));
	expect(screen.getByText("Billie Jean")).toBeTruthy();
	openURL.mockRestore();
});
