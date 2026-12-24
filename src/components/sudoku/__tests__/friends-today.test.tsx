// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FriendsToday } from "#/components/sudoku/daily/FriendsToday";
import { LocaleProvider } from "#/lib/i18n";

let friends: unknown;
vi.mock("convex/react", () => ({ useQuery: () => friends }));

function show() {
	render(
		<LocaleProvider initialLocale="en">
			<FriendsToday date="2026-12-24" seconds={300} />
		</LocaleProvider>,
	);
}

describe("FriendsToday", () => {
	afterEach(cleanup);

	it("ranks you among friends by time", () => {
		friends = [
			{ name: "Bo", avatar: null, hue: null, seconds: 200 },
			{ name: "Cy", avatar: null, hue: null, seconds: 400 },
		];
		show();
		const rows = screen.getAllByRole("listitem").map((row) => row.textContent);
		expect(rows).toEqual(["1Bo3:20", "2You5:00", "3Cy6:40"]);
	});

	it("says when no friend finished yet", () => {
		friends = [];
		show();
		expect(
			screen.getByText("None of your friends finished today's daily yet."),
		).toBeTruthy();
	});
});
