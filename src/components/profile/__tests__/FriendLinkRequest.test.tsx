// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { FriendLinkRequest } from "../FriendLinkRequest";

const calls = { sendRequest: vi.fn(), previewLink: vi.fn() };
vi.mock("convex/react", () => ({
	useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
	useMutation: (ref: never) =>
		getFunctionName(ref) === "friends:sendRequest"
			? calls.sendRequest
			: calls.previewLink,
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, children }: { to: string; children: ReactNode }) => (
		<a href={to}>{children}</a>
	),
}));
vi.mock("@clerk/react", () => ({
	useUser: () => ({ user: { id: "user_ada", firstName: "Ada" } }),
}));

const BO = "jd7a5k1m9x3c8v2b6n4q0w5e7r1t3y9u";

const CY = "k57b2n8m4q6w1e3r5t7y9u0i2o4p6a8s";
const bo = {
	state: "person",
	name: "Bo",
	avatar: null,
	hue: null,
	friends: false,
} as const;

function page(code: string, from?: string) {
	return (
		<LocaleProvider initialLocale="en">
			<FriendLinkRequest code={code} from={from} />
		</LocaleProvider>
	);
}

function open(code: string, from?: string) {
	return render(page(code, from));
}

describe("FriendLinkRequest", () => {
	afterEach(() => {
		cleanup();
		calls.sendRequest.mockReset();
		calls.previewLink.mockReset();
	});

	it("shows who sent the link and sends only once the player confirms", async () => {
		calls.previewLink.mockResolvedValue(bo);
		calls.sendRequest.mockResolvedValue("sent");
		open("k7qm2x", BO);

		expect(screen.getByRole("status").textContent).toBe(
			"Checking who sent this link…",
		);
		await screen.findByText("Send a friend request to Bo?");
		expect(screen.getByText("Bo")).toBeTruthy();
		expect(calls.previewLink).toHaveBeenCalledTimes(1);
		expect(calls.previewLink).toHaveBeenCalledWith({
			code: "K7QM2X",
			from: BO,
		});
		expect(calls.sendRequest).not.toHaveBeenCalled();
		expect(
			screen.getByRole("link", { name: "Cancel" }).getAttribute("href"),
		).toBe("/dashboard");

		fireEvent.click(
			screen.getByRole("button", { name: "Send friend request" }),
		);
		await screen.findByText(
			"Friend request sent. You're friends as soon as they accept.",
		);
		expect(calls.sendRequest).toHaveBeenCalledWith({
			code: "K7QM2X",
			displayName: "Ada",
		});
	});

	it("leaves on Cancel without sending", async () => {
		calls.previewLink.mockResolvedValue(bo);
		open("K7QM2X", BO);
		const cancel = await screen.findByRole("link", { name: "Cancel" });
		fireEvent.click(cancel);
		expect(calls.sendRequest).not.toHaveBeenCalled();
	});

	it("starts afresh for another link, never keeping the last sharer", async () => {
		calls.previewLink.mockResolvedValueOnce(bo);
		const view = open("K7QM2X", BO);
		await screen.findByText("Send a friend request to Bo?");
		calls.previewLink.mockResolvedValueOnce({ state: "unknown" });
		view.rerender(page("WX2YZ3", CY));
		expect(screen.queryByText("Bo")).toBeNull();
		await screen.findByText("This friend link doesn't work any more.");
		expect(calls.previewLink).toHaveBeenLastCalledWith({
			code: "WX2YZ3",
			from: CY,
		});
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("names nobody for a link whose code has more in it", () => {
		open("K7QM2XEXTRA", BO);
		expect(screen.getByRole("status").textContent).toBe(
			"This friend link isn't complete.",
		);
		expect(calls.previewLink).not.toHaveBeenCalled();
	});

	it("offers nothing to send for a dead or blocked link, or your own", async () => {
		calls.previewLink.mockResolvedValue({ state: "unknown" });
		open("K7QM2X", BO);
		await screen.findByText("This friend link doesn't work any more.");
		expect(screen.queryByRole("button")).toBeNull();
		cleanup();

		calls.previewLink.mockResolvedValue({ state: "own" });
		open("K7QM2X", BO);
		await screen.findByText(
			"This is your own friend link. Share it with a friend.",
		);
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("says when you're already friends instead of asking", async () => {
		calls.previewLink.mockResolvedValue({
			state: "person",
			name: "Bo",
			avatar: null,
			hue: null,
			friends: true,
		});
		open("K7QM2X", BO);
		await screen.findByText("You're already friends with Bo.");
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("asks by code for a link without a sharer, and looks nobody up", () => {
		open("K7QM2X");
		expect(
			screen.getByText(
				"Send a friend request to the player with code K7Q M2X?",
			),
		).toBeTruthy();
		open("K7QM2X", "Not An Id");
		expect(calls.previewLink).not.toHaveBeenCalled();
	});

	it("says a link without a whole code isn't complete", () => {
		open("K7Q", BO);
		expect(screen.getByRole("status").textContent).toBe(
			"This friend link isn't complete.",
		);
		expect(calls.previewLink).not.toHaveBeenCalled();
	});

	it("says so when looking fails", async () => {
		calls.previewLink.mockRejectedValue(new Error("offline"));
		open("K7QM2X", BO);
		await screen.findByText(
			"That didn't work. Check your connection and try again.",
		);
	});
});
