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
const cancel = vi.hoisted(() =>
	vi.fn((_args: unknown) => Promise.resolve(null)),
);
/** What `sessions.ownSeat` answers for the held seat. */
const own = vi.hoisted(() => ({ seat: "p1" as string | null }));
vi.mock("convex/react", () => ({
	useMutation: () => cancel,
	useQuery: () => own.seat,
}));
const forgetSeat = vi.hoisted(() => vi.fn());
vi.mock("#/lib/games/seat", () => ({ forgetSeat }));

import { LocaleProvider } from "#/lib/i18n";
import type { Id } from "../../../../convex/_generated/dataModel";
import { LobbyExitActions } from "../LobbyExitActions";

function renderActions(status = "lobby") {
	return render(
		<LocaleProvider initialLocale="en">
			<LobbyExitActions
				sessionId={"s1" as Id<"gameSessions">}
				sessionStatus={status}
				hostParticipantId={"p1" as Id<"sessionParticipants">}
			/>
		</LocaleProvider>,
	);
}

describe("LobbyExitActions (APP-2243)", () => {
	afterEach(() => {
		cleanup();
		cancel.mockReset();
		cancel.mockImplementation(() => Promise.resolve(null));
		navigate.mockClear();
		forgetSeat.mockClear();
		own.seat = "p1";
		auth.signedIn = false;
	});

	function confirmClose() {
		fireEvent.click(screen.getByRole("button", { name: "Close room" }));
		const dialog = screen.getByRole("alertdialog", {
			name: "Close this room?",
		});
		const confirm = [...dialog.querySelectorAll("button")].find(
			(button) => button.textContent === "Close room",
		);
		fireEvent.click(confirm as HTMLElement);
		return dialog;
	}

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
		confirmClose();
		await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/" }));
		expect(cancel).toHaveBeenCalledWith(
			expect.objectContaining({ sessionId: "s1", hostParticipantId: "p1" }),
		);
		expect(forgetSeat).toHaveBeenCalledWith("s1");
	});

	it("keeps the seat and says so when closing fails", async () => {
		cancel.mockImplementation(() => Promise.reject(new Error("offline")));
		renderActions();
		confirmClose();
		await screen.findByText("Something went wrong. Please try again.");
		// Focus is back on a choice, so Tab keeps cycling inside the dialog.
		expect(document.activeElement?.textContent).toBe("Close room");
		expect(navigate).not.toHaveBeenCalled();
		expect(forgetSeat).not.toHaveBeenCalled();
		expect(screen.getByRole("alertdialog")).toBeTruthy();
	});

	it("can't be dismissed while the room is closing", async () => {
		let finish = () => {};
		cancel.mockImplementation(
			() =>
				new Promise((resolve) => {
					finish = () => resolve(null);
				}),
		);
		renderActions();
		const dialog = confirmClose();
		const keep = screen.getByRole("button", { name: "Keep it" });
		expect((keep as HTMLButtonElement).disabled).toBe(true);
		// Focus stays in the dialog, so Escape reaches it and not a menu behind.
		expect(document.activeElement).toBe(dialog);
		const behind = vi.fn();
		window.addEventListener("keydown", behind);
		fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
		window.removeEventListener("keydown", behind);
		expect(behind).not.toHaveBeenCalled();
		expect(screen.getByRole("alertdialog")).toBeTruthy();
		finish();
		await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/" }));
	});

	it("offers nothing once the room has started", () => {
		renderActions("active");
		expect(screen.queryByRole("button", { name: "Close room" })).toBeNull();
		expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
	});

	it("offers nothing for a seat that is no longer this caller's", () => {
		own.seat = null;
		renderActions();
		expect(screen.queryByRole("button", { name: "Close room" })).toBeNull();
	});

	it("keeps the room when the host changes their mind", () => {
		renderActions();
		fireEvent.click(screen.getByRole("button", { name: "Close room" }));
		fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
		expect(screen.queryByText("Close this room?")).toBeNull();
		expect(cancel).not.toHaveBeenCalled();
	});
});
