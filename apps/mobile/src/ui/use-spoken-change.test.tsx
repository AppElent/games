import { renderHook } from "@testing-library/react-native";
import { AccessibilityInfo, Platform } from "react-native";
import { useSpokenChange } from "./use-spoken-change";

let announce: jest.SpyInstance;
const os = Platform.OS;

beforeEach(() => {
	announce = jest
		.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
		.mockImplementation(() => {});
	announce.mockClear();
});

afterEach(() => {
	Platform.OS = os;
	jest.restoreAllMocks();
});

type Props = { text: string | null };
const spoken = () => announce.mock.calls.map(([text]) => text);

async function track(
	first: string | null,
	options?: Parameters<typeof useSpokenChange>[1],
) {
	const hook = await renderHook(
		({ text }: Props) => useSpokenChange(text, options),
		{ initialProps: { text: first } },
	);
	return (text: string | null) => hook.rerender({ text });
}

describe("useSpokenChange", () => {
	it("on iOS reads a changed line once, queued, and not the one it opens on", async () => {
		const show = await track("Pick a team");
		expect(spoken()).toEqual([]);
		await show("Waiting for Ann");
		await show("Waiting for Ann");
		expect(spoken()).toEqual(["Waiting for Ann"]);
		expect(announce).toHaveBeenCalledWith("Waiting for Ann", { queue: true });
	});

	it("stays quiet when the line goes away, and reads it when it comes back", async () => {
		const show = await track("Paused");
		await show(null);
		expect(spoken()).toEqual([]);
		await show("Paused");
		expect(spoken()).toEqual(["Paused"]);
	});

	it("reads a line that lands with its panel when onMount says so", async () => {
		await track("Round 2: Team A wins", { onMount: true });
		expect(spoken()).toEqual(["Round 2: Team A wins"]);
	});

	it("leaves a live-region line to TalkBack on Android, so it is not read twice", async () => {
		Platform.OS = "android";
		const show = await track("Pick a team");
		await show("Waiting for Ann");
		expect(spoken()).toEqual([]);
	});

	it("reads a line without a live region on Android too", async () => {
		Platform.OS = "android";
		const show = await track("Turn 1", { liveRegion: false });
		await show("Turn 2");
		expect(spoken()).toEqual(["Turn 2"]);
	});
});
