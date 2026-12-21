import { fireEvent, screen } from "@testing-library/react-native";
import * as WebBrowser from "expo-web-browser";
import feed from "../../../../../../packages/core/src/__tests__/fixtures/whats-new-feed.json";
import { renderScreen } from "../../../../test/render-screen";
import type { Locale } from "../../../i18n";
import { STORAGE_KEYS, writeText } from "../../../storage/local-store";
import { resetWhatsNewForTests } from "./use-whats-new";
import { WhatsNewScreen } from "./whats-new-screen";

jest.mock("expo-web-browser", () => ({
	openBrowserAsync: jest.fn(() => Promise.resolve({ type: "opened" })),
}));
jest.mock("expo-constants", () => ({
	__esModule: true,
	default: { expoConfig: { version: "1.0.0" } },
}));

const fetchFeed = jest.spyOn(globalThis, "fetch");
const respond = (body: unknown) =>
	fetchFeed.mockImplementation(() =>
		Promise.resolve({
			ok: true,
			json: async () => body,
		} as unknown as Response),
	);

async function renderIn(locale: Locale) {
	writeText(STORAGE_KEYS.locale, locale);
	await renderScreen(<WhatsNewScreen />);
}

beforeEach(() => {
	resetWhatsNewForTests();
	fetchFeed.mockReset();
	respond(feed);
});

it.each([
	["nl", "VERSIE 1.0.0 · DEZE VERSIE", "25 november 2026", "Opgelost"],
	["en", "VERSION 1.0.0 · THIS VERSION", "25 November 2026", "Fixed"],
] as const)(
	"lists the releases this phone may see, in %s",
	async (locale, header, date, fixed) => {
		await renderIn(locale);
		expect(await screen.findByText(header)).toBeTruthy();
		expect(screen.getByText(date)).toBeTruthy();
		expect(screen.getByText(fixed)).toBeTruthy();
		// 1.1.0 is not in the App Store yet, and this phone runs 1.0.0.
		expect(screen.queryByText(/1\.1\.0/)).toBeNull();
	},
);

it("labels screenshots in the app's language and sizes them from the feed", async () => {
	const shot = {
		url: "https://appelent.nl/assets/table.webp",
		width: 402,
		height: 630,
		alt: { nl: "De kaarttafel", en: "The card table" },
	};
	const withShot = structuredClone(feed);
	const item = withShot.releases.find((r) => r.id === "1.0.0")?.updates[0]
		?.new[0];
	if (!item) throw new Error("fixture has no 1.0.0 item");
	item.screenshots = [shot];
	respond(withShot);
	await renderIn("nl");
	const image = await screen.findByLabelText(shot.alt.nl);
	expect(image.props.style).toEqual(
		expect.arrayContaining([{ aspectRatio: shot.width / shot.height }]),
	);
});

it("links to the full page in the app's language", async () => {
	await renderIn("en");
	await fireEvent.press(await screen.findByText("All changes on appelent.nl"));
	expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(feed.page.en);
});

it("says so, and links to appelent.nl, when the feed will not load", async () => {
	fetchFeed.mockRejectedValue(new TypeError("Network request failed"));
	await renderIn("en");
	expect(await screen.findByText("Can't load what's new")).toBeTruthy();
	expect(screen.getByRole("button", { name: "Open appelent.nl" })).toBeTruthy();
});

it("links each update to its release on appelent.nl", async () => {
	await renderIn("en");
	await fireEvent.press(
		await screen.findByTestId("whats-new-update-link-1.0.0-0"),
	);
	expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
		feed.releases[1]?.page.en,
	);
});
