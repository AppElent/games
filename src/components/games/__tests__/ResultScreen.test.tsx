// @vitest-environment jsdom
import { buildProfileStats } from "@arcadeclub/core/profile-stats";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { ResultScreen } from "../ResultScreen";

vi.mock("convex/react", () => ({
	useQuery: () => ({
		stats: buildProfileStats([
			{ gameType: "dice-games", status: "completed", won: true },
		]),
	}),
}));
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

function show() {
	render(
		<LocaleProvider initialLocale="en">
			<ResultScreen
				result={{
					game: "dice-games",
					title: "Anna wins!",
					winners: [{ name: "Anna", id: "private-seat" }],
				}}
			>
				<p>232</p>
			</ResultScreen>
		</LocaleProvider>,
	);
}
it("keeps the game score, shows the profile totals and shares only the public result", async () => {
	const share = vi.fn().mockResolvedValue(undefined);
	vi.stubGlobal("navigator", { share });
	show();
	expect(screen.getByRole("heading").textContent).toBe("Anna wins!");
	expect(screen.getByText("232")).toBeTruthy();
	expect(screen.getByText(/1 played · 1 won/)).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Share result" }));
	expect(share).toHaveBeenCalledWith({
		text: "Arcade Club · Dice Club\nAnna wins!",
	});
});
it("offers selectable text when both system sharing and clipboard fail", async () => {
	vi.stubGlobal("navigator", {
		share: vi.fn().mockRejectedValue(new Error("Unavailable")),
	});
	show();
	fireEvent.click(screen.getByRole("button", { name: "Share result" }));
	await waitFor(() =>
		expect(screen.getByRole("status").textContent).toContain("Anna wins!"),
	);
});
