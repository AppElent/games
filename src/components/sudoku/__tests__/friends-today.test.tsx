// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FriendsToday } from "#/components/sudoku/daily/FriendsToday";
import { LocaleProvider } from "#/lib/i18n";

let today: unknown;
vi.mock("convex/react", () => ({ useQuery: () => today }));

function show() {
	render(
		<LocaleProvider initialLocale="en">
			<FriendsToday date="2026-12-24" />
		</LocaleProvider>,
	);
}

describe("FriendsToday", () => {
	afterEach(cleanup);

	it("ranks you among friends by time", () => {
		today = {
			seconds: 300,
			friends: [
				{ name: "Bo", avatar: null, hue: null, seconds: 200 },
				{ name: "Cy", avatar: null, hue: null, seconds: 400 },
			],
		};
		show();
		const rows = screen.getAllByRole("listitem").map((row) => row.textContent);
		expect(rows).toEqual(["1Bo3:20", "2You5:00", "3Cy6:40"]);
	});

	it("says when no friend finished yet", () => {
		today = { seconds: 300, friends: [] };
		show();
		expect(
			screen.getByText("None of your friends finished this daily yet."),
		).toBeTruthy();
	});

	it("shows nothing until your own solve is checked", () => {
		today = null;
		show();
		expect(screen.queryByText("Friends on this daily")).toBeNull();
	});
});
