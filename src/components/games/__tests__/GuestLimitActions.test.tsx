// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const location = { href: "/beat-the-clock/new" };
vi.mock("@tanstack/react-router", () => ({
	useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
		select({ location }),
}));

/** `guestRooms.openRoom` as the server answers it (APP-2218). */
const server = vi.hoisted(() => ({
	room: null as null | {
		sessionId: string;
		participantId: string;
		gameType: string;
	},
	args: [] as unknown[],
}));
vi.mock("convex/react", () => ({
	useQuery: (_query: unknown, args: unknown) => {
		server.args.push(args);
		return args === "skip" ? undefined : server.room;
	},
}));
const reload = vi.hoisted(() => vi.fn());
vi.mock("#/lib/games/use-host-session", () => ({ reloadIntoSession: reload }));

import type { GuestLimitError } from "@arcadeclub/core/guest-hosting";
import { LocaleProvider } from "#/lib/i18n";
import { GuestLimitActions } from "../GuestLimitActions";

function renderActions(code: GuestLimitError) {
	return render(
		<LocaleProvider initialLocale="en">
			<GuestLimitActions code={code} />
		</LocaleProvider>,
	);
}

describe("GuestLimitActions", () => {
	afterEach(() => {
		cleanup();
		server.room = null;
		server.args = [];
		reload.mockReset();
	});

	it("takes a guest refused a second room back to the first", () => {
		server.room = {
			sessionId: "s1",
			participantId: "p1",
			gameType: "hitster",
		};
		renderActions("guestRoomOpen");
		fireEvent.click(screen.getByRole("button", { name: "Back to your room" }));
		expect(reload).toHaveBeenCalledWith("hitster", server.room);
		expect(
			screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
		).toBe("/sign-in?redirect=%2Fbeat-the-clock%2Fnew");
	});

	it("offers sign-in alone at the hourly cap", () => {
		renderActions("guestHostingFull");
		expect(screen.queryByRole("button")).toBeNull();
		expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();
		expect(server.args.every((args) => args === "skip")).toBe(true);
	});
});
