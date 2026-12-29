// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({
	useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
		select({ location: { href: "/beat-the-clock/s1" } }),
	useNavigate: () => navigate,
}));
const auth = vi.hoisted(() => ({ signedIn: false }));
vi.mock("@clerk/react", () => ({
	Show: ({ when, children }: { when: string; children: React.ReactNode }) =>
		(when === "signed-in") === auth.signedIn ? children : null,
}));
const cancel = vi.hoisted(() => vi.fn(() => Promise.resolve(null)));
vi.mock("convex/react", () => ({ useMutation: () => cancel }));

import { LocaleProvider } from "#/lib/i18n";
import type { Id } from "../../../../convex/_generated/dataModel";
import { LobbyExitActions } from "../LobbyExitActions";

function renderActions() {
	return render(
		<LocaleProvider initialLocale="en">
			<LobbyExitActions
				sessionId={"s1" as Id<"gameSessions">}
				hostParticipantId={"p1" as Id<"sessionParticipants">}
			/>
		</LocaleProvider>,
	);
}

describe("LobbyExitActions (APP-2243)", () => {
	afterEach(() => {
		cleanup();
		cancel.mockClear();
		navigate.mockClear();
	});

	it("offers a guest host sign-in that comes back to the room", () => {
		auth.signedIn = false;
		renderActions();
		expect(
			screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
		).toBe("/sign-in?redirect=%2Fbeat-the-clock%2Fs1");
		expect(
			screen.getByText("This room stays open and moves to your account."),
		).toBeTruthy();
	});

	it("shows no sign-in to an account", () => {
		auth.signedIn = true;
		renderActions();
		expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
		expect(screen.getByRole("button", { name: "Close room" })).toBeTruthy();
	});

	it("closes the room for everyone after asking, then goes home", async () => {
		renderActions();
		fireEvent.click(screen.getByRole("button", { name: "Close room" }));
		expect(screen.getByText("Close this room?")).toBeTruthy();
		const confirm = screen
			.getAllByRole("button", { name: "Close room" })
			.find((button) => button.closest("[role=dialog],[role=alertdialog]"));
		fireEvent.click(confirm as HTMLElement);
		await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/" }));
		expect(cancel).toHaveBeenCalledWith(
			expect.objectContaining({ sessionId: "s1", hostParticipantId: "p1" }),
		);
	});

	it("keeps the room when the host changes their mind", () => {
		renderActions();
		fireEvent.click(screen.getByRole("button", { name: "Close room" }));
		fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
		expect(screen.queryByText("Close this room?")).toBeNull();
		expect(cancel).not.toHaveBeenCalled();
	});
});
