import { fireEvent, screen } from "@testing-library/react-native";
import { renderScreen } from "../../../test/render-screen";
import { useQuery } from "../../convex/query-cache";
import { NotificationsSection } from "./notifications-section";
import { usePush } from "./push-provider";

const mockSetSetting = jest.fn(() => Promise.resolve(null));
const mockAsk = jest.fn(() => Promise.resolve(true));

jest.mock("convex/react", () => ({
	useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
	useMutation: () =>
		Object.assign(mockSetSetting, {
			withOptimisticUpdate: () => mockSetSetting,
		}),
}));
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ isLoaded: true, isSignedIn: true }),
}));

function pushState(
	permission: "granted" | "undetermined" | "denied" | "unavailable",
) {
	jest.mocked(usePush).mockReturnValue({
		permission,
		ask: mockAsk,
		signOut: jest.fn(),
	});
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(useQuery).mockReturnValue({
		turn: true,
		roomJoin: false,
		invite: true,
		friendRequest: true,
	});
});

describe("NotificationsSection", () => {
	it("shows one switch per push, as the account saved them, and saves a change", async () => {
		pushState("granted");
		await renderScreen(<NotificationsSection />);
		expect(screen.getByTestId("notifications-turn").props.value).toBe(true);
		expect(screen.getByTestId("notifications-roomJoin").props.value).toBe(
			false,
		);
		expect(screen.queryByTestId("notifications-allow")).toBeNull();
		await fireEvent(
			screen.getByTestId("notifications-turn"),
			"valueChange",
			false,
		);
		expect(mockSetSetting).toHaveBeenCalledWith({ event: "turn", on: false });
	});

	it("asks iOS straight away when the player turns notifications on here", async () => {
		pushState("undetermined");
		await renderScreen(<NotificationsSection />);
		await fireEvent.press(screen.getByTestId("notifications-allow"));
		expect(mockAsk).toHaveBeenCalledWith("settings");
	});

	it("points to Settings when iOS has notifications off", async () => {
		pushState("denied");
		await renderScreen(<NotificationsSection />);
		expect(screen.getByTestId("notifications-open-settings")).toBeTruthy();
	});

	it("shows nothing where this phone can't get pushes", async () => {
		pushState("unavailable");
		await renderScreen(<NotificationsSection />);
		expect(screen.queryByTestId("notifications-turn")).toBeNull();
	});
});
