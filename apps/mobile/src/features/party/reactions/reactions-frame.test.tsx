import { messages } from "@arcadeclub/core/messages";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { useState } from "react";
import { AccessibilityInfo, Text } from "react-native";
import { renderScreen } from "../../../../test/render-screen";
import { useQuery } from "../../../convex/query-cache";
import * as avatars from "../../profile/avatar/avatar";
import { serverClock } from "../../sessions/room/use-presence-now";
import type { SeatArgs } from "../../sessions/use-seated-session";
import { ReactionsFrame } from "./reactions-frame";
import type { ReactionRow } from "./use-party-reactions";

// The animation libraries need their native side; plain stand-ins do here.
jest.mock(
	"react-native-reanimated",
	() => require("../../../../test/reanimated-mock").reanimatedMock,
);
jest.mock(
	"react-native-worklets",
	() => require("../../../../test/reanimated-mock").workletsMock,
);

/** How far the server's clock is from this phone's. */
let mockServerSkew = 0;
const mockSend = jest.fn((_args: unknown) => Promise.resolve("sent"));
jest.mock("convex/react", () => ({
	...jest.requireActual("convex/react"),
	useConvexConnectionState: () => ({ isWebSocketConnected: true }),
	// The clock call answers the server's time.
	useMutation: (reference: never) =>
		jest.requireActual("convex/server").getFunctionName(reference) ===
		"reactions:clock"
			? () => Promise.resolve(Date.now() + mockServerSkew)
			: (args: unknown) => mockSend(args),
}));

const copy = messages.en.party.reactions;
const seat = {
	sessionId: "session-1",
	participantId: "me",
	guestId: "guest_1",
} as unknown as SeatArgs;
const avatarRender = jest.spyOn(avatars, "Avatar");
const participants = [
	{ _id: "me", displayName: "Bob", avatar: "fox", hue: "pink" },
	{ _id: "ann", displayName: "Ann" },
	{ _id: "cy", displayName: "Cy" },
] as const;
/** A reaction sent `age` ms ago (fake timers fake the clock too). */
const row = (
	id: string,
	participantId = "ann",
	emoji = "😂",
	age = 0,
): ReactionRow => ({
	_id: id,
	participantId,
	emoji,
	sentAt: Date.now() - age,
});

function frame(secret = false) {
	return (
		<ReactionsFrame
			sessionId="session-1"
			seat={seat}
			enabled
			secret={secret}
			participants={participants}
		>
			<Text>Room</Text>
		</ReactionsFrame>
	);
}

/** Renders the frame again, as a new query answer would. */
let refresh = () => {};
function Room() {
	const [, setTick] = useState(0);
	refresh = () => setTick((tick) => tick + 1);
	return frame();
}
const answer = async (rows: ReactionRow[]) => {
	jest.mocked(useQuery).mockReturnValue(rows as never);
	await act(async () => refresh());
};

/** Bubbles are hidden from the screen reader, which hears an announcement. */
const HIDDEN = { includeHiddenElements: true };

const tray = () => screen.getAllByLabelText(/^React with/);

beforeEach(() => {
	jest.useFakeTimers();
	mockSend.mockClear();
	jest.mocked(useQuery).mockReturnValue([] as never);
});
afterEach(() => jest.useRealTimers());

describe("reaction tray", () => {
	it("offers the five reactions and sends one as this seat", async () => {
		await renderScreen(frame());
		expect(tray()).toHaveLength(5);
		await fireEvent.press(screen.getByLabelText("React with 🔥"));
		expect(mockSend).toHaveBeenCalledWith({ ...seat, emoji: "🔥" });
	});

	it("rests for 2 s after a tap", async () => {
		await renderScreen(frame());
		await fireEvent.press(screen.getByLabelText("React with 👏"));
		for (const key of tray()) expect(key).toBeDisabled();
		await fireEvent.press(screen.getByLabelText("React with 🎉"));
		expect(mockSend).toHaveBeenCalledTimes(1);

		await act(async () => jest.advanceTimersByTime(1_999));
		expect(tray()[0]).toBeDisabled();
		await act(async () => jest.advanceTimersByTime(1));
		for (const key of tray()) expect(key).toBeEnabled();
	});

	it("is off, and says why, while this phone holds the secret", async () => {
		await renderScreen(frame(true));
		expect(screen.getByText(copy.secret)).toBeTruthy();
		for (const key of tray()) expect(key).toBeDisabled();
		await fireEvent.press(screen.getByLabelText("React with 😮"));
		expect(mockSend).not.toHaveBeenCalled();
	});
});

describe("reaction bubbles", () => {
	it("shows only reactions that arrive after the room opened, for 2 s", async () => {
		const announce = jest.spyOn(
			AccessibilityInfo,
			"announceForAccessibilityWithOptions",
		);
		jest.mocked(useQuery).mockReturnValue([row("old")] as never);
		await renderScreen(<Room />);
		expect(screen.queryAllByTestId("reaction-bubble", HIDDEN)).toHaveLength(0);

		await answer([row("new", "cy", "🎉"), row("old")]);
		const bubbles = screen.getAllByTestId("reaction-bubble", HIDDEN);
		expect(bubbles).toHaveLength(1);
		expect(bubbles[0]).toHaveTextContent("🎉Cy");
		expect(announce).toHaveBeenCalledWith("Cy reacted 🎉", { queue: true });

		await act(async () => jest.advanceTimersByTime(2_000));
		expect(screen.queryAllByTestId("reaction-bubble", HIDDEN)).toHaveLength(0);
	});

	it("names your own bubble You and speaks at most once every 5 s", async () => {
		const announce = jest
			.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
			.mockClear();
		await renderScreen(<Room />);
		await answer([row("a", "me", "👏")]);
		expect(screen.getByTestId("reaction-bubble", HIDDEN)).toHaveTextContent(
			`👏${copy.you}`,
		);
		expect(avatarRender.mock.calls.map(([props]) => props)).toContainEqual(
			expect.objectContaining({ name: "Bob", avatar: "fox", hue: "pink" }),
		); // Your own reaction is not read back to you.
		expect(announce).not.toHaveBeenCalled();

		await answer([row("b"), row("a", "me")]);
		await answer([row("c", "cy"), row("b"), row("a", "me")]);
		expect(announce).toHaveBeenCalledTimes(1);
		expect(announce).toHaveBeenLastCalledWith("Ann reacted 😂", {
			queue: true,
		});
		expect(screen.getAllByTestId("reaction-bubble", HIDDEN)).toHaveLength(3);
	});

	it("shows a live arrival for the full 2 s on a phone clock 5 s fast", async () => {
		// The clock call teaches the room this phone runs 5 s ahead.
		mockServerSkew = -5_000;
		await renderScreen(<Room />);
		await act(async () => {});
		expect(serverClock.now() - Date.now()).toBe(-5_000);
		await answer([row("live", "ann", "😂", 5_000)]);
		expect(screen.getAllByTestId("reaction-bubble", HIDDEN)).toHaveLength(1);
		await act(async () => jest.advanceTimersByTime(1_999));
		expect(screen.getAllByTestId("reaction-bubble", HIDDEN)).toHaveLength(1);
		await act(async () => jest.advanceTimersByTime(1));
		expect(screen.queryAllByTestId("reaction-bubble", HIDDEN)).toHaveLength(0);
		mockServerSkew = 0;
		const at = Date.now();
		serverClock.sample(at, at, at);
	});

	it("drops a reaction a reconnect brings back too late, and cuts a late one short", async () => {
		const announce = jest
			.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
			.mockClear();
		await renderScreen(<Room />);
		await answer([row("stale", "cy", "🎉", 60_000)]);
		expect(screen.queryAllByTestId("reaction-bubble", HIDDEN)).toHaveLength(0);
		expect(announce).not.toHaveBeenCalled();

		await answer([row("late", "ann", "😂", 1_500), row("stale", "cy")]);
		expect(screen.getAllByTestId("reaction-bubble", HIDDEN)).toHaveLength(1);
		await act(async () => jest.advanceTimersByTime(500));
		expect(screen.queryAllByTestId("reaction-bubble", HIDDEN)).toHaveLength(0);
	});

	it("judges a reconnect's batch newest first, so older rows never pass as live", async () => {
		const announce = jest
			.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
			.mockClear();
		await renderScreen(<Room />);
		await answer([
			row("mine", "me", "🔥"),
			row("half-minute", "ann", "😂", 30_000),
			row("minute", "cy", "🎉", 60_000),
		]);
		expect(screen.getAllByTestId("reaction-bubble", HIDDEN)).toHaveLength(1);
		expect(announce).not.toHaveBeenCalled();
	});
});
