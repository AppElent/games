/**
 * Native and network modules a render test can't load in Node. Registered for
 * every test by `jest.setup.ts`, and only as far as a screen under test needs:
 * add a mock here when a new render test fails to import a module, not before.
 *
 * Tests steer these, they do not re-mock them: `jest.mocked(useQuery)
 * .mockReturnValue(table)` decides what a Convex query returns.
 */

// Sentry starts at app launch (`observability/init`), never in a screen test.
jest.mock("@sentry/react-native", () => ({
	init: jest.fn(),
	captureException: jest.fn(),
	setTag: jest.fn(),
	setContext: jest.fn(),
	addBreadcrumb: jest.fn(),
	wrap: <T>(component: T) => component,
	feedbackIntegration: jest.fn(() => ({ options: {} })),
}));

// Router: screens read `useRouter` and set a header title through `Stack.Screen`.
jest.mock("expo-router", () => ({
	Stack: { Screen: () => null },
	useRouter: () => ({
		push: jest.fn(),
		replace: jest.fn(),
		back: jest.fn(),
		dismiss: jest.fn(),
		dismissTo: jest.fn(),
	}),
	useLocalSearchParams: () => ({}),
	// Focus effects run only on a screen the user is looking at; none under test.
	useFocusEffect: jest.fn(),
	useIsFocused: jest.fn(() => false),
}));

// Clerk: signed out. The real package boots clerk-js, which leaves handles open.
// A test signs a user in with `jest.mocked(useUser).mockReturnValue(...)`.
jest.mock("@clerk/expo", () => ({
	useUser: jest.fn(() => ({ isLoaded: true, isSignedIn: false, user: null })),
	useAuth: () => ({
		isLoaded: true,
		isSignedIn: false,
		getToken: jest.fn(),
		signOut: jest.fn(),
	}),
}));

jest.mock("expo-keep-awake", () => ({
	useKeepAwake: jest.fn(),
	activateKeepAwakeAsync: jest.fn(),
	deactivateKeepAwake: jest.fn(),
}));

jest.mock("expo-haptics", () => ({
	// Promises, as the real calls return: `haptics` chains on them.
	impactAsync: jest.fn(() => Promise.resolve()),
	notificationAsync: jest.fn(() => Promise.resolve()),
	selectionAsync: jest.fn(() => Promise.resolve()),
	ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
	NotificationFeedbackType: {
		Success: "success",
		Warning: "warning",
		Error: "error",
	},
}));

// Convex: no deployment. Hooks return nothing until a test sets a query result.
jest.mock("convex/react", () => ({
	...jest.requireActual("convex/react"),
	useConvexAuth: () => ({ isLoading: false, isAuthenticated: false }),
	useConvexConnectionState: jest.fn(() => ({ isWebSocketConnected: true })),
	// A test steers it, e.g. `jest.mocked(useMutation).mockImplementation(…)` for a refused move.
	useMutation: jest.fn(() =>
		Object.assign(
			jest.fn(() => Promise.resolve(null)),
			{ withOptimisticUpdate() { return this; } },
		),
	),
	useAction: () => jest.fn(() => Promise.resolve(null)),
}));

// The cached `useQuery` every screen reads through; see `src/convex/query-cache.tsx`.
jest.mock("../src/convex/query-cache", () => ({
	useQuery: jest.fn(),
	usePaginatedQuery: jest.fn(() => ({
		results: [],
		status: "LoadingFirstPage",
		loadMore: jest.fn(),
	})),
}));

// Push notifications: no native module. iOS has not been asked yet.
jest.mock("expo-notifications", () => ({
	setNotificationHandler: jest.fn(),
	getPermissionsAsync: jest.fn(() =>
		Promise.resolve({ granted: false, canAskAgain: true }),
	),
	requestPermissionsAsync: jest.fn(() =>
		Promise.resolve({ granted: true, canAskAgain: false }),
	),
	getExpoPushTokenAsync: jest.fn(() =>
		Promise.resolve({ data: "ExponentPushToken[test]" }),
	),
	getLastNotificationResponse: jest.fn(() => null),
	addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
	getAllScheduledNotificationsAsync: jest.fn(() => Promise.resolve([])),
	scheduleNotificationAsync: jest.fn((request: { identifier?: string }) =>
		Promise.resolve(request.identifier ?? "scheduled"),
	),
	cancelScheduledNotificationAsync: jest.fn(() => Promise.resolve()),
	setNotificationChannelAsync: jest.fn(() => Promise.resolve(null)),
	getNotificationChannelAsync: jest.fn(() => Promise.resolve(null)),
	SchedulableTriggerInputTypes: { DAILY: "daily", DATE: "date" },
	AndroidImportance: { NONE: 2, DEFAULT: 5 },
	IosAuthorizationStatus: { PROVISIONAL: 3, EPHEMERAL: 4 },
	DEFAULT_ACTION_IDENTIFIER: "expo.modules.notifications.actions.DEFAULT",
}));

// Screens render without the root's `PushProvider`; its own tests unmock it.
jest.mock("../src/features/notifications/push-provider", () => ({
	...jest.requireActual("../src/features/notifications/push-provider"),
	usePush: jest.fn(() => ({
		permission: null,
		notifications: null,
		ask: jest.fn(() => Promise.resolve(false)),
		signOut: jest.fn(() => Promise.resolve()),
	})),
	useAskForPushOnStart: jest.fn(),
}));

// SwiftUI's time picker: a plain view that reports a picked time.
jest.mock("@expo/ui/community/datetime-picker", () => {
	const { createElement } = require("react");
	const { View } = require("react-native");
	return {
		DateTimePicker: (props: Record<string, unknown>) =>
			createElement(View, { ...props, testID: props.testID }),
	};
});
