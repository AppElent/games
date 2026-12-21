// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import feed from "../../../../packages/core/src/__tests__/fixtures/whats-new-feed.json";
import { resetWhatsNewForTests, SEEN_KEY } from "../use-whats-new";
import { IDLE_MS, WhatsNewNotice } from "../WhatsNewNotice";

let mockPath = "/";
let mockFullscreen = false;
vi.mock("@tanstack/react-router", () => ({
	useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
		select({
			location: { pathname: mockPath },
			matches: [
				{ routeId: "__root__", staticData: {} },
				{ routeId: mockPath, staticData: { fullscreen: mockFullscreen } },
			],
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

it("links each update to its release on appelent.nl", async () => {
	renderNotice("en");
	await screen.findByRole("button", { name: "Got it" });
	const link = screen.getByRole("link", { name: "11 December 2026" });
	expect(link.getAttribute("href")).toBe(feed.releases[0].page.en);
});

it("closes from the button at the top", async () => {
	renderNotice("en");
	const close = await screen.findByRole("button", { name: "Close" });
	act(() => close.click());
	expect(screen.queryByText("New in Arcade Club")).toBeNull();
});

it("waits while someone joins or signs in", async () => {
	for (const path of ["/join", "/sign-in", "/sign-up"]) {
		mockPath = path;
		renderNotice();
		await flush();
		expect(screen.queryByText("New in Arcade Club")).toBeNull();
		cleanup();
	}
	expect(fetchFeed).not.toHaveBeenCalled();
});

it("steps aside when a game fills the screen, and comes back after", async () => {
	const view = renderNotice("en");
	await screen.findByRole("button", { name: "Got it" });
	mockFullscreen = true;
	view.rerender(
		<LocaleProvider initialLocale="en">
			<WhatsNewNotice />
		</LocaleProvider>,
	);
	expect(screen.queryByText("New in Arcade Club")).toBeNull();
	mockFullscreen = false;
	view.rerender(
		<LocaleProvider initialLocale="en">
			<WhatsNewNotice />
		</LocaleProvider>,
	);
	expect(await screen.findByText("New in Arcade Club")).toBeTruthy();
});

it("waits until nobody has typed for a moment", async () => {
	vi.useFakeTimers({ shouldAdvanceTime: true });
	const code = document.createElement("input");
	const name = document.createElement("input");
	document.body.appendChild(code);
	document.body.appendChild(name);
	code.focus();
	renderNotice("en");
	await flush();
	expect(fetchFeed).toHaveBeenCalled();
	expect(screen.queryByText("New in Arcade Club")).toBeNull();
	expect(seen()).toBeNull();

	// Leaving the field, then a Join press within the moment: still nothing.
	act(() => code.blur());
	await act(() => vi.advanceTimersByTimeAsync(IDLE_MS / 2));
	act(() => name.focus());
	await act(() => vi.advanceTimersByTimeAsync(IDLE_MS));
	expect(screen.queryByText("New in Arcade Club")).toBeNull();

	act(() => name.blur());
	await act(() => vi.advanceTimersByTimeAsync(IDLE_MS));
	expect(await screen.findByText("New in Arcade Club")).toBeTruthy();
	expect(seen()).toBe(JSON.stringify("1.1.0@2026-12-11"));
	vi.useRealTimers();
	code.remove();
	name.remove();
});

it("does not show a release another tab showed while it waited", async () => {
	vi.useFakeTimers({ shouldAdvanceTime: true });
	const field = document.createElement("input");
	document.body.appendChild(field);
	field.focus();
	renderNotice("en");
	await flush();
	store.set(SEEN_KEY, JSON.stringify("1.1.0@2026-12-11"));
	act(() => field.blur());
	await act(() => vi.advanceTimersByTimeAsync(IDLE_MS * 2));
	expect(screen.queryByText("New in Arcade Club")).toBeNull();
	vi.useRealTimers();
	field.remove();
});

it("stops waiting when it unmounts", async () => {
	const field = document.createElement("input");
	document.body.appendChild(field);
	field.focus();
	const removed = vi.spyOn(document, "removeEventListener");
	const view = renderNotice("en");
	await flush();
	view.unmount();
	expect(removed).toHaveBeenCalledWith("focusin", expect.any(Function));
	expect(removed).toHaveBeenCalledWith("focusout", expect.any(Function));
	removed.mockRestore();
	field.remove();
});
