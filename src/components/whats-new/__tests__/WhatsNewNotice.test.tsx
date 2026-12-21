// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import feed from "../../../../packages/core/src/__tests__/fixtures/whats-new-feed.json";
import { resetWhatsNewForTests, SEEN_KEY } from "../use-whats-new";
import { WhatsNewNotice } from "../WhatsNewNotice";

let mockPath = "/";
let mockFullscreen = false;
vi.mock("@tanstack/react-router", () => ({
	useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
		select({
			location: { pathname: mockPath },
			matches: [{ staticData: { fullscreen: mockFullscreen } }],
		}),
	Link: ({
		children,
		onClick,
	}: {
		children: React.ReactNode;
		onClick: () => void;
	}) => (
		<a href="/whats-new" onClick={onClick}>
			{children}
		</a>
	),
}));

const fetchFeed = vi.fn();
let store = new Map<string, string>();
const seen = () => store.get(SEEN_KEY) ?? null;

beforeAll(() => {
	// jsdom has no modal dialogs.
	HTMLDialogElement.prototype.showModal = function showModal() {
		this.setAttribute("open", "");
	};
	HTMLDialogElement.prototype.close = function close() {
		this.removeAttribute("open");
	};
});

beforeEach(() => {
	resetWhatsNewForTests();
	// Node's own localStorage shadows jsdom's and is off without a file.
	store = new Map();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => store.set(key, value),
		removeItem: (key: string) => store.delete(key),
	});
	mockPath = "/";
	mockFullscreen = false;
	fetchFeed.mockReset();
	fetchFeed.mockImplementation(async () => Response.json(feed));
	vi.stubGlobal("fetch", fetchFeed);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const flush = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

function renderNotice(locale: "en" | "nl" = "en") {
	return render(
		<LocaleProvider initialLocale={locale}>
			<WhatsNewNotice />
		</LocaleProvider>,
	);
}

it("shows the release the web runs once, in the app's language", async () => {
	renderNotice("nl");
	// The dialog opens in an effect after the feed arrives.
	const gotIt = await screen.findByRole("button", { name: "Begrepen" });
	expect(
		screen.getByRole("dialog", { name: "Nieuw in Arcade Club" }),
	).toBeTruthy();
	expect(screen.getByText("Versie 1.1.0")).toBeTruthy();
	expect(screen.getByText("11 december 2026")).toBeTruthy();
	const shot = screen.getByAltText(
		feed.releases[0].updates[0].new[0].screenshots[0].alt.nl,
	);
	expect(shot.getAttribute("width")).toBe("840");
	expect(shot.getAttribute("height")).toBe("517");
	expect(seen()).toBe(JSON.stringify("1.1.0@2026-12-11"));

	act(() => gotIt.click());
	expect(screen.queryByText("Nieuw in Arcade Club")).toBeNull();

	cleanup();
	resetWhatsNewForTests();
	renderNotice("nl");
	await flush();
	expect(screen.queryByText("Nieuw in Arcade Club")).toBeNull();
});

it("waits while a game fills the screen", async () => {
	mockFullscreen = true;
	renderNotice();
	await flush();
	expect(fetchFeed).not.toHaveBeenCalled();
	expect(screen.queryByText("New in Arcade Club")).toBeNull();
});

it("shows nothing offline or on a feed it cannot read", async () => {
	fetchFeed.mockRejectedValueOnce(new TypeError("Failed to fetch"));
	renderNotice();
	await flush();
	expect(screen.queryByText("New in Arcade Club")).toBeNull();
	cleanup();
	fetchFeed.mockImplementationOnce(async () =>
		Response.json({ schemaVersion: 2 }),
	);
	renderNotice();
	await flush();
	expect(screen.queryByText("New in Arcade Club")).toBeNull();
	expect(seen()).toBeNull();
});
