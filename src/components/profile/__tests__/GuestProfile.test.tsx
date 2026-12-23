// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { GuestProfile } from "../GuestProfile";

const queries = vi.hoisted(() => ({ args: [] as unknown[] }));

vi.mock("convex/react", () => ({
	useQuery: (_query: unknown, args: unknown) => {
		queries.args.push(args);
		return args === "skip" ? undefined : { avatar: "fox", hue: "pink" };
	},
	useMutation: () => vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
	useRouterState: () => "/dashboard",
}));
vi.mock("#/lib/games/sessions", () => ({
	getOrCreateGuestIdentity: () => ({
		id: "guest_11111111-2222-4333-8444-555555555555",
		displayName: "Noor",
		createdAt: 0,
	}),
}));

afterEach(cleanup);

describe("GuestProfile", () => {
	it("shows the guest's avatar by this browser's guest id, and asks to sign in", () => {
		render(
			<LocaleProvider initialLocale="en">
				<GuestProfile />
			</LocaleProvider>,
		);
		expect(queries.args).toContainEqual({
			guestId: "guest_11111111-2222-4333-8444-555555555555",
		});
		expect(screen.getByText("Noor")).toBeTruthy();
		expect(screen.getByText("Guest on this browser")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Pink · Fox" })).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
		).toContain("/sign-in");
	});
});
