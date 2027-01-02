import { render, screen } from "@testing-library/react-native";
import TabsLayout from "../../../../../app/(tabs)/_layout";
import { api } from "../../../../convex/api";
import { useQuery } from "../../../../convex/query-cache";
import { LocaleProvider } from "../../../../i18n";
import { AppearanceProvider } from "../../../../theme/appearance";
import { useBackendAuthReady } from "../../../sessions/use-backend-auth-ready";

jest.mock("../../../sessions/use-backend-auth-ready", () => ({
	useBackendAuthReady: jest.fn(),
}));
jest.mock("expo-router/native-tabs", () => {
	const { Text, View } = jest.requireActual("react-native");
	const Trigger = Object.assign(
		({ children }: { children: React.ReactNode }) => <View>{children}</View>,
		{
			Label: Text,
			Icon: () => null,
			Badge: ({ children }: { children: string }) => (
				<Text testID="badge">{children}</Text>
			),
		},
	);
	return {
		NativeTabs: Object.assign(
			({ children }: { children: React.ReactNode }) => <View>{children}</View>,
			{ Trigger },
		),
	};
});

it("subscribes only after authentication and clears the Profile badge at zero", async () => {
	const auth = jest.mocked(useBackendAuthReady);
	const query = jest.mocked(useQuery);
	auth.mockReturnValue({ ready: false, isSignedIn: true, loading: true });
	const tabs = () => (
		<LocaleProvider>
			<AppearanceProvider>
				<TabsLayout />
			</AppearanceProvider>
		</LocaleProvider>
	);
	await render(tabs());
	expect(query).toHaveBeenCalledWith(api.friends.pendingCount, "skip");
	expect(screen.queryByTestId("badge")).toBeNull();
	auth.mockReturnValue({ ready: true, isSignedIn: true, loading: false });
	query.mockReturnValue(2);
	await screen.rerender(tabs());
	expect(query).toHaveBeenCalledWith(api.friends.pendingCount, {});
	expect(screen.getByTestId("badge")).toHaveTextContent("2");
	query.mockReturnValue(0);
	await screen.rerender(tabs());
	expect(screen.queryByTestId("badge")).toBeNull();
});
