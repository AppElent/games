// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";

const auth = vi.hoisted(() => ({ signedIn: false }));
/** `guestRooms.hosting` as the server answers it (APP-1285). */
const cap = vi.hoisted(() => ({ fullUntil: null as number | null }));
vi.mock("convex/react", () => ({
	useQuery: (_query: unknown, args: unknown) =>
		args === "skip" ? undefined : { fullUntil: cap.fullUntil },
}));
vi.mock("@clerk/react", () => ({
	Show: ({ when, children }: { when: string; children: ReactNode }) =>
		(when === "signed-in") === auth.signedIn ? children : null,
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({
		to,
		children,
		className,
	}: {
		to: string;
		children: ReactNode;
		className?: string;
	}) => (
		<a href={to} className={className}>
			{children}
		</a>
	),
}));

import { PartyLanding } from "../PartyLanding";

function renderEn(node: ReactNode) {
	return render(<LocaleProvider initialLocale="en">{node}</LocaleProvider>);
}

describe("party landing pages (APP-1234)", () => {
	afterEach(cleanup);

	it.each([
		["hitster", "/hitster/new"],
		["beat-the-clock", "/beat-the-clock/new"],
	] as const)(
		"%s offers Host a room, Join with a code and How to play",
		(game, settings) => {
			auth.signedIn = true;
			renderEn(<PartyLanding game={game} />);
			expect(
				screen.getByRole("link", { name: "Host a room" }).getAttribute("href"),
			).toBe(settings);
			expect(
				screen
					.getByRole("link", { name: "Join with a code" })
					.getAttribute("href"),
			).toBe("/join");
			expect(
				screen.getByRole("link", { name: "How to play" }).getAttribute("href"),
			).toBe("#how-to-play");
		},
	);

	it("makes hosting the primary action for a signed-in player", () => {
		auth.signedIn = true;
		renderEn(<PartyLanding game="hitster" />);
		const host = screen.getByRole("link", { name: "Host a room" });
		const join = screen.getByRole("link", { name: "Join with a code" });
		expect(host.className).toContain("bg-[var(--club-cyan)]");
		expect(join.className).toContain("club-btn-outline");
		expect(
			host.compareDocumentPosition(join) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("lets a signed-out visitor host as a guest, after Join with a code (APP-1285)", () => {
		auth.signedIn = false;
		cap.fullUntil = null;
		renderEn(<PartyLanding game="hitster" />);
		const host = screen.getByRole("link", { name: "Host a room" });
		expect(host.getAttribute("href")).toBe("/hitster/new");
		const join = screen.getByRole("link", { name: "Join with a code" });
		// A guest most likely came to join: joining leads, hosting follows.
		expect(join.className).toContain("bg-[var(--club-cyan)]");
		expect(host.className).toContain("club-btn-outline");
		expect(
			join.compareDocumentPosition(host) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("asks a signed-out visitor to sign in at the guest cap, returning to the room settings", () => {
		auth.signedIn = false;
		cap.fullUntil = Date.now() + 60_000;
		renderEn(<PartyLanding game="beat-the-clock" />);
		expect(screen.queryByRole("link", { name: "Host a room" })).toBeNull();
		const host = screen.getByRole("link", {
			name: "Sign in to host right now",
		});
		expect(host.getAttribute("href")).toContain(
			encodeURIComponent("/beat-the-clock/new"),
		);
		expect(host.className).toContain("club-btn-outline");
	});
});
