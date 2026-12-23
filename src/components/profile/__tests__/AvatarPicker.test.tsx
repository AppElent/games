// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { AvatarPicker } from "../AvatarPicker";

const save = vi.fn();
vi.mock("convex/react", () => ({ useMutation: () => save }));
vi.mock("@clerk/react", () => ({
	useUser: () => ({ user: { id: "user_ada" } }),
}));

function open(onClose = vi.fn()) {
	// Strict, as the app renders it: effects run, clean up and run again.
	render(
		<StrictMode>
			<LocaleProvider initialLocale="en">
				<AvatarPicker
					name="Ada"
					avatar="fox"
					hue="pink"
					guestId={undefined}
					onClose={onClose}
				/>
			</LocaleProvider>
		</StrictMode>,
	);
	return onClose;
}

describe("AvatarPicker", () => {
	afterEach(() => {
		cleanup();
		save.mockReset();
	});

	it("keeps Save disabled until the pick changes, then saves for the account", async () => {
		save.mockResolvedValue(null);
		const onClose = open();
		const button = screen.getByRole("button", { name: "Save" });
		expect(button).toHaveProperty("disabled", true);
		fireEvent.click(screen.getByRole("button", { name: "Violet" }));
		fireEvent.click(screen.getByRole("button", { name: "Owl" }));
		expect(button).toHaveProperty("disabled", false);
		fireEvent.click(button);
		await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
		expect(save).toHaveBeenCalledWith({
			avatar: "owl",
			hue: "violet",
			expectedSubject: "user_ada",
		});
	});

	it("holds the rest of the page, its header too, inert while open", () => {
		const page = document.createElement("header");
		document.body.appendChild(page);
		open();
		expect(page.inert).toBe(true);
		expect(screen.getByRole("dialog").closest("[inert]")).toBeNull();
		cleanup();
		expect(page.inert).toBe(false);
		page.remove();
	});

	it("stays open with an error when saving fails", async () => {
		save.mockRejectedValue(new Error("offline"));
		const onClose = open();
		fireEvent.click(screen.getByRole("button", { name: "Owl" }));
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		expect(
			await screen.findByText(
				"Couldn't save your avatar. Check your connection and try again.",
			),
		).toBeTruthy();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("lets the player cancel while a save waits for the connection", () => {
		save.mockReturnValue(new Promise(() => {}));
		const onClose = open();
		fireEvent.click(screen.getByRole("button", { name: "Owl" }));
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(onClose).toHaveBeenCalledTimes(1);
	});
});
