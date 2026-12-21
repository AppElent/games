// @vitest-environment jsdom
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	HeadContent,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { LocaleProvider, readClientLocale, useI18n } from "#/lib/i18n";
import {
	activeClientLocale,
	resetShownLocale,
	TitleSync,
} from "#/lib/i18n/TitleSync";
import { pageHead } from "#/lib/page-title";

let switchLocale: ((locale: "en" | "nl") => void) | undefined;

function LocaleSwitch() {
	switchLocale = useI18n().setLocale;
	return null;
}

function buildRouter() {
	const rootRoute = createRootRoute({
		loader: () => ({ locale: activeClientLocale() ?? readClientLocale() }),
		component: () => (
			<LocaleProvider initialLocale={rootRoute.useLoaderData().locale}>
				<HeadContent />
				<TitleSync />
				<LocaleSwitch />
				<Outlet />
			</LocaleProvider>
		),
	});
	const accountRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/account",
		component: () => null,
		head: ({ matches }) =>
			pageHead(matches, (m) => m.common.pageTitles.account),
	});
	const chessRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/chess",
		component: () => null,
		head: ({ matches }) => pageHead(matches, (m) => m.catalog.chess.title),
	});
	const dashboardRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/dashboard",
		component: () => null,
		head: ({ matches }) =>
			pageHead(matches, (m) => m.common.pageTitles.dashboard),
	});
	return createRouter({
		routeTree: rootRoute.addChildren([
			accountRoute,
			chessRoute,
			dashboardRoute,
		]),
		history: createMemoryHistory({ initialEntries: ["/dashboard"] }),
	});
}

beforeEach(() => {
	// biome-ignore lint/suspicious/noDocumentCookie: the app stores the language choice in this cookie.
	document.cookie = "lang=nl; path=/";
});

afterEach(() => {
	cleanup();
	switchLocale = undefined;
	resetShownLocale();
	// biome-ignore lint/suspicious/noDocumentCookie: reset the cookie between tests.
	document.cookie = "lang=; path=/; max-age=0";
});

it("titles the page in the chosen language and follows a language switch", async () => {
	const router = buildRouter();
	render(<RouterProvider router={router} />);
	await waitFor(() =>
		expect(document.title).toBe("Mijn spellen · Arcade Club"),
	);

	act(() => switchLocale?.("en"));
	await waitFor(() => expect(document.title).toBe("My games · Arcade Club"));

	await act(() => router.navigate({ to: "/chess" }));
	await waitFor(() => expect(document.title).toBe("Chess · Arcade Club"));
});

it("keeps the title in the shown language when the cookie disagrees", async () => {
	const router = buildRouter();
	render(<RouterProvider router={router} />);
	await waitFor(() =>
		expect(document.title).toBe("Mijn spellen · Arcade Club"),
	);

	// Another tab switched to English; this tab still shows Dutch.
	// biome-ignore lint/suspicious/noDocumentCookie: simulates the other tab.
	document.cookie = "lang=en; path=/";
	// Any reload of the root data (TitleSync, an action) re-runs the loader.
	await act(() => router.invalidate());
	await act(() => router.navigate({ to: "/chess" }));
	expect(router.state.matches[0]?.loaderData).toEqual({ locale: "nl" });
	await waitFor(() => expect(document.title).toBe("Schaken · Arcade Club"));
});
