// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children }: { children: React.ReactNode }) => (
		<a href="/">{children}</a>
	),
}));

import { LocaleProvider } from "#/lib/i18n";
import { FullscreenGameShell } from "../FullscreenGameShell";

describe("FullscreenGameShell menu", () => {
	afterEach(cleanup);

	it("shows a game's own choices between Resume and Return to Games", () => {
		render(
			<LocaleProvider initialLocale="en">
				<FullscreenGameShell
					title="Music Timeline"
					menuActions={<button type="button">Close room</button>}
				>
					<p>room</p>
				</FullscreenGameShell>
			</LocaleProvider>,
		);
		expect(screen.queryByRole("button", { name: "Close room" })).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
		const labels = [
			...document.querySelectorAll(".club-overlay button, .club-overlay a"),
		].map((el) => el.textContent);
		expect(labels).toEqual(["Resume", "Close room", "Return to Games"]);
	});
});
