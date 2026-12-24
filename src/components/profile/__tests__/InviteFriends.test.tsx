// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import type { Id } from "../../../../convex/_generated/dataModel";
import { InviteFriendsButton, type InviteSession } from "../InviteFriends";

const invite = vi.fn().mockResolvedValue("sent");
let authenticated = true;
vi.mock("convex/react", () => ({
	useConvexAuth: () => ({ isLoading: false, isAuthenticated: authenticated }),
	useMutation: () => invite,
	useQuery: (ref: never) =>
		getFunctionName(ref) === "friends:overview"
			? {
					friends: [
						{
							playerId: "p_bo",
							name: "Bo",
							avatar: null,
							hue: null,
							room: null,
						},
					],
				}
			: [
					{ seatId: "s_bo", name: "Bo", avatar: null, hue: null, friend: true },
					{
						seatId: "s_cy",
						name: "Cy",
						avatar: null,
						hue: null,
						friend: false,
					},
				],
}));

const room: InviteSession = {
	sessionId: "session-1" as Id<"gameSessions">,
	isHost: true,
	status: "lobby",
	joinCode: "ABCD",
};

function show(session: InviteSession = room) {
	render(
		<LocaleProvider initialLocale="en">
			<InviteFriendsButton session={session} />
		</LocaleProvider>,
	);
}

describe("InviteFriendsButton", () => {
	afterEach(() => {
		cleanup();
		invite.mockClear();
		authenticated = true;
	});

	it("is only for the signed-in host of an open room", () => {
		show({ ...room, isHost: false });
		show({ ...room, status: "completed" });
		authenticated = false;
		show();
		expect(
			screen.queryByRole("button", { name: "Invite a friend" }),
		).toBeNull();
	});

	it("lists friends once and recent players, and invites by seat", async () => {
		show();
		fireEvent.click(screen.getByRole("button", { name: "Invite a friend" }));
		expect(screen.getAllByText("Bo")).toHaveLength(1);
		const buttons = screen.getAllByRole("button", { name: "Invite" });
		fireEvent.click(buttons[1] as HTMLElement);
		await screen.findByRole("button", { name: "Invited" });
		expect(invite).toHaveBeenCalledWith({
			sessionId: "session-1",
			seatId: "s_cy",
		});
	});

	it("says when the player is already in the room", async () => {
		invite.mockResolvedValueOnce("inRoom");
		show();
		fireEvent.click(screen.getByRole("button", { name: "Invite a friend" }));
		const buttons = screen.getAllByRole("button", { name: "Invite" });
		fireEvent.click(buttons[0] as HTMLElement);
		await screen.findByRole("button", { name: "In your room" });
	});
});
