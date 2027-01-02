/**
 * Root of the app.
 *
 * The native splash stays up until Clerk has read the cached session and the
 * window colour is set, so the router never paints a frame before it knows
 * who is signed in or which scheme applies. Clerk keeps its last client in a
 * resource cache, so a cold start offline loads from it instead of waiting
 * for a network that never answers.
 *
 * Provider order (outermost first): appearance, gestures, locale, Clerk,
 * Convex, the query cache scoped to the signed-in user, safe area,
 * navigation theme. Language sits outside Clerk because it belongs to the
 * phone and has to apply to the sign-in screens too.
 *
 * There is no signed-in shell: guests play everything except
 * hosting online rooms, so `(auth)` is a modal stack over the tabs.
 *
 * Push notifications and the daily Sudoku reminder (`features/notifications`)
 * sit just inside the router, which they read and drive, and never ask
 * anything at launch.
 */
// First, so a crash while the rest of the app loads is still reported.
import "../src/observability/init";
import { ClerkProvider, useAuth } from "@clerk/expo";
import { resourceCache } from "@clerk/expo/resource-cache";
import { tokenCache } from "@clerk/expo/token-cache";
import * as Sentry from "@sentry/react-native";
import {
	DarkTheme,
	DefaultTheme,
	type ErrorBoundaryProps,
	ErrorBoundary as RouterErrorBoundary,
	Stack,
	ThemeProvider,
	useRouter,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { type ReactNode, useEffect, useState } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { publishableKey } from "../src/auth/config";
import { takeReturnTarget } from "../src/auth/return-target";
import { AppConvexProvider } from "../src/convex/provider";
import { AppQueryCacheProvider } from "../src/convex/query-cache";
import { PushProvider } from "../src/features/notifications/push-provider";
import { PushReleaseRetry } from "../src/features/notifications/push-release-retry";
import { PushTapLinks } from "../src/features/notifications/push-tap-links";
import { SudokuReminderSync } from "../src/features/notifications/use-sudoku-reminder";
import { useGuestClaim } from "../src/features/profile/avatar/use-guest-claim";
import { useForgetProfileOnLeave } from "../src/features/profile/home/use-forget-profile-on-leave";
import { useSudokuInputSettingsSync } from "../src/features/sudoku/grid/use-sudoku-input-settings";
import { useSudokuCloudSync } from "../src/features/sudoku/saves/use-sudoku-cloud-sync";
import { LocaleProvider } from "../src/i18n";
import { sentryEnabled } from "../src/observability/init";
import { useNavigationBreadcrumbs } from "../src/observability/navigation";
import { bestEffort, reportError } from "../src/observability/report";
import { AppearanceProvider, useAppearance, useTokens } from "../src/theme";
import { headerOptions } from "../src/ui/header-options";
import { lockPortrait } from "../src/ui/orientation";

SplashScreen.preventAutoHideAsync();
// iOS starts portrait from the config plugin, Android from this call.
lockPortrait();

/** Deep links into a modal or game still get the tabs beneath them. */
export const unstable_settings = { anchor: "(tabs)" };

/**
 * Expo Router's own error screen plus a report: its boundary catches what
 * would otherwise reach the global handler, so Sentry would never see it.
 */
export function ErrorBoundary(props: ErrorBoundaryProps) {
	const { error } = props;
	useEffect(() => {
		reportError(error);
	}, [error]);
	return <RouterErrorBoundary {...props} />;
}

export default sentryEnabled ? Sentry.wrap(RootLayout) : RootLayout;

function RootLayout() {
	return (
		<AppearanceProvider>
			<ThemedRoot />
		</AppearanceProvider>
	);
}

function ThemedRoot() {
	const { scheme, colors } = useAppearance();
	const [windowReady, setWindowReady] = useState(false);
	const baseTheme = scheme === "dark" ? DarkTheme : DefaultTheme;
	const window = { flex: 1, backgroundColor: colors.bg };

	useEffect(() => {
		let active = true;
		// React's root still paints the background if the OS rejects it.
		bestEffort(SystemUI.setBackgroundColorAsync(colors.bg)).then(() => {
			if (active) setWindowReady(true);
		});
		return () => {
			active = false;
		};
	}, [colors.bg]);

	const navigationTheme = {
		...baseTheme,
		colors: {
			...baseTheme.colors,
			primary: colors.accent,
			background: colors.bg,
			card: colors.surface,
			text: colors.text,
			border: colors.border,
			notification: colors.pink,
		},
	};

	return (
		<GestureHandlerRootView style={window}>
			<LocaleProvider>
				<ClerkProvider
					publishableKey={publishableKey}
					tokenCache={tokenCache}
					__experimental_resourceCache={resourceCache}
				>
					<AppConvexProvider>
						<ScopedQueryCache>
							<SafeAreaProvider>
								<ThemeProvider value={navigationTheme}>
									<View style={window}>
										<StatusBar style={scheme === "dark" ? "light" : "dark"} />
										<RootNavigator windowReady={windowReady} />
									</View>
								</ThemeProvider>
							</SafeAreaProvider>
						</ScopedQueryCache>
					</AppConvexProvider>
				</ClerkProvider>
			</LocaleProvider>
		</GestureHandlerRootView>
	);
}

/**
 * A sign-in or sign-out drops every retained subscription; leaving an account
 * also drops its kept profile, however the sign-out came.
 */
function ScopedQueryCache({ children }: { children: ReactNode }) {
	const { userId } = useAuth();
	useForgetProfileOnLeave(userId);
	return (
		<AppQueryCacheProvider scope={userId ?? "guest"}>
			{children}
		</AppQueryCacheProvider>
	);
}

function RootNavigator({ windowReady }: { windowReady: boolean }) {
	const colors = useTokens();
	const { isLoaded, userId } = useAuth();
	const router = useRouter();
	const ready = isLoaded && windowReady;
	useNavigationBreadcrumbs();
	useSudokuCloudSync();
	useSudokuInputSettingsSync();
	useGuestClaim();

	// A sign-in that was asked to come back (`auth/return-target`) rebuilt the
	// tree on Play; go back to where it started.
	useEffect(() => {
		if (!ready || !userId) return;
		const target = takeReturnTarget(userId);
		if (target) router.navigate(target);
	}, [ready, userId, router]);

	useEffect(() => {
		if (ready) SplashScreen.hideAsync();
	}, [ready]);

	// Still resolving the cached session; the splash covers this.
	if (!ready) return null;

	return (
		<PushProvider>
			<PushTapLinks />
			<PushReleaseRetry />
			<SudokuReminderSync />
			<Stack screenOptions={headerOptions(colors)}>
				<Stack.Screen name="(tabs)" options={{ headerShown: false }} />
				<Stack.Screen
					name="(auth)"
					options={{ headerShown: false, presentation: "modal" }}
				/>
				<Stack.Screen name="scan" options={{ presentation: "modal" }} />
			</Stack>
		</PushProvider>
	);
}
