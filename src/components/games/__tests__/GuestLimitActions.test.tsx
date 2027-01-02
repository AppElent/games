// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	renderHook,
	screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const location = { href: "/beat-the-clock/new" };
vi.mock("@tanstack/react-router", () => ({
	useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
		select({ location }),
}));

/** `guestRooms.openRoom` as the server answers it (APP-2218). */
const server = vi.hoisted(() => ({
	room: null as
		| undefined
		| null
		| {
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
vi.mock("#/lib/games/sessions", () => ({ useGuestId: () => "guest-1" }));
const reload = vi.hoisted(() => vi.fn());
vi.mock("#/lib/games/use-host-session", () => ({ reloadIntoSession: reload }));

import { LocaleProvider } from "#/lib/i18n";
import { GuestLimitActions, useGuestRoomLimit } from "../GuestLimitActions";

const ROOM = { sessionId: "s1", participantId: "p1", gameType: "hitster" };

function renderActions(room: typeof ROOM | null) {
	return render(
		<LocaleProvider initialLocale="en">
			<GuestLimitActions room={room as never} />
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
		renderActions(ROOM);
		fireEvent.click(screen.getByRole("button", { name: "Back to your room" }));
		expect(reload).toHaveBeenCalledWith("hitster", ROOM);
		expect(
			screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
		).toBe("/sign-in?redirect=%2Fbeat-the-clock%2Fnew");
	});

	it("offers sign-in alone until the room is known", () => {
		renderActions(null);
		expect(screen.queryByRole("button")).toBeNull();
		expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();
	});
});

describe("useGuestRoomLimit", () => {
	afterEach(() => {
		server.room = null;
		server.args = [];
	});

	it("blocks while the guest's room is open or loading, and goes stale once it closes", () => {
		const { result, rerender } = renderHook(() =>
			useGuestRoomLimit("guestRoomOpen"),
		);
		expect(result.current).toEqual({ blocked: false, stale: true, room: null });
		server.room = undefined;
		rerender();
		expect(result.current).toEqual({ blocked: true, stale: false, room: null });
		server.room = ROOM;
		rerender();
		expect(result.current).toEqual({ blocked: true, stale: false, room: ROOM });
		expect(server.args.at(-1)).toEqual({ guestId: "guest-1" });
	});

	it("leaves every other error alone, and asks nothing", () => {
		for (const code of ["guestHostingFull", "sessionNotFound", null]) {
			const { result } = renderHook(() => useGuestRoomLimit(code));
			expect(result.current).toEqual({
				blocked: false,
				stale: false,
				room: null,
			});
		}
		expect(server.args.every((args) => args === "skip")).toBe(true);
	});
});
