// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import feed from "../../../../packages/core/src/__tests__/fixtures/whats-new-feed.json";
import { IDLE_MS } from "../quiet";
import { resetWhatsNewForTests, SEEN_KEY } from "../use-whats-new";
import { WhatsNewNotice } from "../WhatsNewNotice";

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
	vi.useFakeTimers({ shouldAdvanceTime: true });
	mockPath = "/";
	mockFullscreen = false;
	fetchFeed.mockReset();
	fetchFeed.mockImplementation(async () => Response.json(feed));
	vi.stubGlobal("fetch", fetchFeed);
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

/** Lets the feed arrive and the page stay quiet long enough to open. */
const flush = () => act(() => vi.advanceTimersByTimeAsync(IDLE_MS + 1));

function renderNotice(locale: "en" | "nl" = "en") {
	return render(
		<LocaleProvider initialLocale={locale}>
			<WhatsNewNotice />
		</LocaleProvider>,
	);
}

it("shows the release the web runs once, in the app's language", async () => {
	renderNotice("nl");
	// The dialog opens once the feed arrives and the page is quiet.
	await flush();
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
	await flush();
	await screen.findByRole("button", { name: "Got it" });
	const link = screen.getByRole("link", { name: "11 December 2026" });
	expect(link.getAttribute("href")).toBe(feed.releases[0].page.en);
});

it("closes from the button at the top", async () => {
	renderNotice("en");
	await flush();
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

it("waits on a party landing page a guest follows from an invite", async () => {
	for (const path of ["/music-timeline", "/beat-the-clock/"]) {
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
	await flush();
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
	code.remove();
	name.remove();
});

it("does not show a release another tab showed while it waited", async () => {
	const field = document.createElement("input");
	document.body.appendChild(field);
	field.focus();
	renderNotice("en");
	await flush();
	// The other tab ran a newer feed; this one must not undo its marker.
	store.set(SEEN_KEY, JSON.stringify("1.1.0@2026-12-18"));
	act(() => field.blur());
	await act(() => vi.advanceTimersByTimeAsync(IDLE_MS * 2));
	expect(screen.queryByText("New in Arcade Club")).toBeNull();
	expect(seen()).toBe(JSON.stringify("1.1.0@2026-12-18"));
	field.remove();
});

it("waits while a button is held, as when Join is pressed", async () => {
	const join = document.createElement("button");
	document.body.appendChild(join);
	const press = (type: string, pointerId = 1) =>
		act(() => {
			join.dispatchEvent(
				Object.assign(new Event(type, { bubbles: true }), { pointerId }),
			);
		});
	// The press starts before the feed arrives and is held past the moment.
	renderNotice("en");
	press("pointerdown");
	await act(() => vi.advanceTimersByTimeAsync(IDLE_MS * 3));
	expect(fetchFeed).toHaveBeenCalled();
	expect(screen.queryByText("New in Arcade Club")).toBeNull();
	expect(seen()).toBeNull();
	// A second finger taps and lifts; the first still holds Join.
	press("pointerdown", 2);
	press("pointerup", 2);
	await act(() => vi.advanceTimersByTimeAsync(IDLE_MS * 2));
	expect(screen.queryByText("New in Arcade Club")).toBeNull();
	press("pointerup");
	await act(() => vi.advanceTimersByTimeAsync(IDLE_MS / 2));
	expect(screen.queryByText("New in Arcade Club")).toBeNull();
	await flush();
	expect(await screen.findByText("New in Arcade Club")).toBeTruthy();
	join.remove();
});

it("stops waiting when it unmounts", async () => {
	const field = document.createElement("input");
	document.body.appendChild(field);
	field.focus();
	const removed = vi.spyOn(document, "removeEventListener");
	const view = renderNotice("en");
	await flush();
	view.unmount();
	expect(removed).toHaveBeenCalledWith("focusin", expect.any(Function), true);
	expect(removed).toHaveBeenCalledWith("pointerup", expect.any(Function), true);
	removed.mockRestore();
	field.remove();
});
