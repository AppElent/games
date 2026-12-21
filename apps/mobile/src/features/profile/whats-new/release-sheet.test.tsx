import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { useIsFocused } from "expo-router";
import { useState } from "react";
import feed from "../../../../../../packages/core/src/__tests__/fixtures/whats-new-feed.json";
import { renderScreen } from "../../../../test/render-screen";
import {
	readText,
	STORAGE_KEYS,
	writeText,
} from "../../../storage/local-store";
import { ReleaseSheet, resetReleaseSheetForTests } from "./release-sheet";
import { resetWhatsNewForTests } from "./use-whats-new";

// The fixture's 1.0.0 reached TestFlight; its 1.1.0 is not in the App Store yet.
let mockVersion = "1.0.0";
jest.mock("expo-constants", () => ({
	__esModule: true,
	default: {
		get expoConfig() {
			return { version: mockVersion };
		},
	},
}));

const fetchFeed = jest.spyOn(globalThis, "fetch");
const ok = () =>
	Promise.resolve({ ok: true, json: async () => feed } as unknown as Response);
const flush = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

beforeEach(() => {
	fetchFeed.mockReset();
	fetchFeed.mockImplementation(ok);
	jest.mocked(useIsFocused).mockReturnValue(true);
	mockVersion = "1.0.0";
	writeText(STORAGE_KEYS.locale, "nl");
	writeText(STORAGE_KEYS.whatsNewSeen, "");
	resetReleaseSheetForTests();
	resetWhatsNewForTests();
});

it("shows the phone's release once after an update and remembers it", async () => {
	writeText(STORAGE_KEYS.whatsNewSeen, "0.9.0@2026-10-01");
	const first = await renderScreen(<ReleaseSheet />);
	expect(await screen.findByText("Nieuw in Arcade Club")).toBeTruthy();
	expect(screen.getByText("Versie 1.0.0")).toBeTruthy();
	expect(readText(STORAGE_KEYS.whatsNewSeen)).toBe("1.0.0@2026-11-25");
	await fireEvent.press(screen.getByTestId("whats-new-sheet-close"));
	expect(screen.queryByText("Nieuw in Arcade Club")).toBeNull();
	await first.unmount();

	// The next launch, same version: nothing.
	resetReleaseSheetForTests();
	await renderScreen(<ReleaseSheet />);
	await flush();
	expect(screen.queryByText("Nieuw in Arcade Club")).toBeNull();
});

it("never announces a version that is not in the App Store yet", async () => {
	mockVersion = "1.1.0";
	await renderScreen(<ReleaseSheet />);
	await flush();
	expect(fetchFeed).toHaveBeenCalled();
	expect(screen.queryByText("Nieuw in Arcade Club")).toBeNull();
	expect(readText(STORAGE_KEYS.whatsNewSeen)).toBe("");
});

it("shows nothing offline, and tries again on a later visit", async () => {
	fetchFeed.mockRejectedValueOnce(new TypeError("Network request failed"));
	const first = await renderScreen(<ReleaseSheet />);
	await flush();
	expect(screen.queryByText("Nieuw in Arcade Club")).toBeNull();
	await first.unmount();
	await renderScreen(<ReleaseSheet />);
	expect(await screen.findByText("Nieuw in Arcade Club")).toBeTruthy();
});

it("waits while Play is covered", async () => {
	jest.mocked(useIsFocused).mockReturnValue(false);
	await renderScreen(<ReleaseSheet />);
	await flush();
	expect(fetchFeed).not.toHaveBeenCalled();
});

it("checks once per launch", async () => {
	const first = await renderScreen(<ReleaseSheet />);
	await waitFor(() => expect(fetchFeed).toHaveBeenCalledTimes(1));
	expect(await screen.findByText("Nieuw in Arcade Club")).toBeTruthy();
	await first.unmount();
	writeText(STORAGE_KEYS.whatsNewSeen, "");
	await renderScreen(<ReleaseSheet />);
	await flush();
	expect(screen.queryByText("Nieuw in Arcade Club")).toBeNull();
});

// Focus comes from the mocked router; a state change re-renders the sheet.
let render = () => {};
function Host() {
	const [, setTick] = useState(0);
	render = () => setTick((n) => n + 1);
	return <ReleaseSheet />;
}

it("steps aside when Play loses focus, and comes back after", async () => {
	await renderScreen(<Host />);
	expect(await screen.findByText("Nieuw in Arcade Club")).toBeTruthy();
	jest.mocked(useIsFocused).mockReturnValue(false);
	await act(async () => render());
	expect(screen.queryByText("Nieuw in Arcade Club")).toBeNull();
	jest.mocked(useIsFocused).mockReturnValue(true);
	await act(async () => render());
	expect(await screen.findByText("Nieuw in Arcade Club")).toBeTruthy();
});
