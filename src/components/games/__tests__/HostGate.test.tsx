// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const location = { href: "/cards/toepen?mode=online" };
vi.mock("@tanstack/react-router", () => ({
	useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
		select({ location }),
}));
vi.mock("@clerk/react", () => ({
	Show: ({ when, children }: { when: string; children: React.ReactNode }) =>
		when === "signed-out" ? children : null,
}));

/** `guestRooms.hosting` as the server answers it (APP-1285). */
const cap = vi.hoisted(() => ({ fullUntil: null as number | null }));
vi.mock("convex/react", () => ({
	useQuery: (_query: unknown, args: unknown) =>
		args === "skip" ? undefined : { fullUntil: cap.fullUntil },
}));

import type { GameType } from "@arcadeclub/core/games";
import { LocaleProvider } from "#/lib/i18n";
import { HostGate } from "../HostGate";

function renderGate(game?: GameType) {
	return render(
		<LocaleProvider initialLocale="en">
			<HostGate game={game}>host controls</HostGate>
		</LocaleProvider>,
	);
}

describe("HostGate", () => {
	afterEach(cleanup);

	it("sends a guest to sign-in with this page to return to (APP-596)", () => {
		renderGate();
		expect(screen.queryByText("host controls")).toBeNull();
		expect(
			screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
		).toBe("/sign-in?redirect=%2Fcards%2Ftoepen%3Fmode%3Donline");
	});

	it("lets a guest host a game guests may host (APP-1285)", () => {
		cap.fullUntil = null;
		renderGate("beat-the-clock");
		expect(screen.getByText("host controls")).toBeTruthy();
	});

	it("asks a guest to sign in at the guest cap", () => {
		cap.fullUntil = Date.now() + 60_000;
		renderGate("hitster");
		expect(screen.queryByText("host controls")).toBeNull();
		expect(screen.getByText("Sign in to host right now")).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
		).toBe("/sign-in?redirect=%2Fcards%2Ftoepen%3Fmode%3Donline");
	});

	it("keeps asking a guest to sign in for every other game", () => {
		cap.fullUntil = null;
		renderGate("live-quiz");
		expect(screen.queryByText("host controls")).toBeNull();
		expect(screen.getByText("Sign in to host")).toBeTruthy();
	});
});
