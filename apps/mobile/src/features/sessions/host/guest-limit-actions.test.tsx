import { messages } from "@arcadeclub/core/messages";
import { fireEvent, screen } from "@testing-library/react-native";
import { useRouter } from "expo-router";
import { renderScreen } from "../../../../test/render-screen";
import { useQuery } from "../../../convex/query-cache";
import { rememberSeat } from "../session-seats";
import { GuestLimitActions } from "./guest-limit-actions";

const gate = messages.en.common.hostGate;
const push = jest.fn();
const replace = jest.fn();
jest.mock("expo-router", () => ({
	...jest.requireActual("expo-router"),
	useRouter: jest.fn(),
}));
jest.mock("../../../convex/query-cache", () => ({ useQuery: jest.fn() }));
jest.mock("../session-seats", () => ({ rememberSeat: jest.fn() }));

beforeEach(() => {
	push.mockClear();
	replace.mockClear();
	jest.mocked(rememberSeat).mockClear();
	jest.mocked(useRouter).mockReturnValue({ push, replace } as never);
});

describe("GuestLimitActions (APP-2218)", () => {
	it("takes a guest refused a second room back to the first", async () => {
		const room = {
			sessionId: "s1",
			participantId: "p1",
			gameType: "beat-the-clock",
		};
		jest.mocked(useQuery).mockReturnValue(room);
		await renderScreen(<GuestLimitActions code="guestRoomOpen" />);
		await fireEvent.press(screen.getByText(gate.backToRoom));
		expect(rememberSeat).toHaveBeenCalledWith(room);
		expect(replace).toHaveBeenCalledWith({
			pathname: "/beat-the-clock/[sessionId]",
			params: { sessionId: "s1" },
		});
		await fireEvent.press(screen.getByTestId("guest-limit-sign-in"));
		expect(push).toHaveBeenCalledWith("/sign-in");
	});

	it("offers sign-in alone at the hourly cap", async () => {
		jest.mocked(useQuery).mockReturnValue(undefined);
		await renderScreen(<GuestLimitActions code="guestHostingFull" />);
		expect(screen.queryByTestId("guest-limit-back")).toBeNull();
		expect(screen.getByTestId("guest-limit-sign-in")).toBeTruthy();
	});
});
