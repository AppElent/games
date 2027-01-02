import { TanStackDevtools } from "@tanstack/react-devtools";
import {
	createRootRoute,
	HeadContent,
	Scripts,
	useRouterState,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { useEffect } from "react";
import { AttentionBadge } from "#/lib/attention/AttentionBadge";
import { THEME_INIT_SCRIPT, ThemeSync } from "#/lib/auth";
import "#/lib/router-static-data";
import { GuestDailiesMove } from "#/components/sudoku/daily/use-sudoku-daily";
import { SudokuInputSettingsSync } from "#/lib/games/sudoku-input-settings";
import { type Locale, LocaleProvider } from "#/lib/i18n";
import { LanguageSync } from "#/lib/i18n/LanguageSync";
import { getSsrLocale } from "#/lib/i18n/server";
import { clientLoaderLocale, TitleSync } from "#/lib/i18n/TitleSync";
import { SentryUser } from "#/lib/observability/user";
import { GuestClaim } from "#/lib/profile/GuestClaim";
import Footer from "../components/Footer";
import Header from "../components/Header";
import { WhatsNewNotice } from "../components/whats-new/WhatsNewNotice";
import ClerkProvider from "../integrations/clerk/provider";
import ConvexProvider from "../integrations/convex/provider";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
	head: () => ({
		meta: [
			{
				charSet: "utf-8",
			},
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1, viewport-fit=cover",
			},
			{
				name: "apple-mobile-web-app-capable",
				content: "yes",
			},
			{
				name: "apple-mobile-web-app-status-bar-style",
				content: "black-translucent",
			},
			{
				name: "mobile-web-app-capable",
				content: "yes",
			},
			{
				name: "theme-color",
				content: "#080a12",
			},
			{
				title: "Arcade Club",
			},
		],
		links: [
			{
				rel: "stylesheet",
				href: appCss,
			},
			{
				rel: "manifest",
				href: "/manifest.webmanifest",
			},
			{
				rel: "apple-touch-icon",
				href: "/apple-touch-icon.png",
			},
		],
	}),
	loader: async (): Promise<{ locale: Locale }> => {
		if (typeof document !== "undefined") {
			return { locale: clientLoaderLocale() };
		}
		const { locale } = await getSsrLocale();
		return { locale: locale as Locale };
	},
	shellComponent: RootDocument,
});

function RootDocument({ children }: { children: React.ReactNode }) {
	const { locale } = Route.useLoaderData();
	const isFullscreen = useRouterState({
		select: (s) => s.matches.some((m) => m.staticData.fullscreen === true),
	});

	useEffect(() => {
		// `pnpm build` generates /sw.js; the dev server has none.
		if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
		navigator.serviceWorker.register("/sw.js").catch(() => {
			// non-fatal: app still works without offline/installable support
		});
	}, []);

	return (
		<html lang={locale} suppressHydrationWarning>
			<head>
				<HeadContent />
				{/* biome-ignore lint/security/noDangerouslySetInnerHtml: static pre-paint script, no user input */}
				<script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
			</head>
			<body className="font-sans antialiased [overflow-wrap:anywhere] selection:bg-cyan-300/30">
				<LocaleProvider initialLocale={locale}>
					<ClerkProvider>
						<ConvexProvider>
							<ThemeSync />
							<SentryUser />
							<LanguageSync />
							<TitleSync />
							<AttentionBadge />
							<GuestClaim />
							<SudokuInputSettingsSync />
							<GuestDailiesMove />
							{!isFullscreen && <Header />}
							{children}
							{!isFullscreen && <Footer />}
							<WhatsNewNotice />
							<TanStackDevtools
								config={{
									position: "bottom-right",
								}}
								plugins={[
									{
										name: "Tanstack Router",
										render: <TanStackRouterDevtoolsPanel />,
									},
								]}
							/>
						</ConvexProvider>
					</ClerkProvider>
				</LocaleProvider>
				<Scripts />
			</body>
		</html>
	);
}
