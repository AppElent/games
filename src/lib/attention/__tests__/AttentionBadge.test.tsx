// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { AttentionBadge, badgeLabel, countedTitle } from "../AttentionBadge";

let attention: unknown;
let signedIn = true;
vi.mock("convex/react", () => ({
	useConvexAuth: () => ({ isAuthenticated: signedIn }),
	useQuery: (_ref: unknown, args: unknown) =>
		args === "skip" ? undefined : attention,
}));

const FORMAT = "({count}) {title}";

describe("countedTitle", () => {
	it("puts the count before the title, replacing an earlier one", () => {
		expect(countedTitle("Backgammon · Arcade Club", 2, FORMAT)).toBe(
			"(2) Backgammon · Arcade Club",
		);
		expect(countedTitle("(2) Arcade Club", 3, FORMAT)).toBe("(3) Arcade Club");
		expect(countedTitle("(9+) Arcade Club", 0, FORMAT)).toBe("Arcade Club");
	});

	it("caps the count at 9+", () => {
		expect(badgeLabel(9)).toBe("9");
		expect(badgeLabel(12)).toBe("9+");
	});
});

describe("AttentionBadge", () => {
	beforeEach(() => {
		document.title = "Arcade Club";
		signedIn = true;
	});
	afterEach(() => {
		cleanup();
		document.getElementById("attention-icon")?.remove();
	});

	it("counts turns, joins, invites and requests on the title, and keeps it there when a route rewrites the title", async () => {
		attention = { turns: 1, joins: 1, invites: 0, requests: 1 };
		render(
			<LocaleProvider initialLocale="en">
				<AttentionBadge />
			</LocaleProvider>,
		);
		expect(document.title).toBe("(3) Arcade Club");
		document.title = "Backgammon · Arcade Club";
		await waitFor(() =>
			expect(document.title).toBe("(3) Backgammon · Arcade Club"),
		);
	});

	it("shows the plain title and favicon when nothing waits, or for a guest", async () => {
		attention = { turns: 0, joins: 0, invites: 0, requests: 0 };
		const view = render(
			<LocaleProvider initialLocale="en">
				<AttentionBadge />
			</LocaleProvider>,
		);
		expect(document.title).toBe("Arcade Club");
		await waitFor(() =>
			expect(
				(document.getElementById("attention-icon") as HTMLLinkElement).href,
			).toMatch(/\/favicon\.ico$/),
		);
		view.unmount();
		signedIn = false;
		attention = { turns: 4, joins: 0, invites: 0, requests: 0 };
		render(
			<LocaleProvider initialLocale="en">
				<AttentionBadge />
			</LocaleProvider>,
		);
		expect(document.title).toBe("Arcade Club");
	});
});
