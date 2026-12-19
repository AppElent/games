// @vitest-environment jsdom
import { messages } from "@arcadeclub/core/messages";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionBundleRoute } from "./SessionBundleRoute";

vi.mock("#/lib/i18n", () => ({ useMessages: () => messages.en }));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to }: { children: ReactNode; to: string }) => (
		<a href={to}>{children}</a>
	),
}));
vi.mock("#/components/games/FullscreenGamePage", () => ({
	FullscreenGamePage: ({ children }: { children: ReactNode }) => (
		<main>{children}</main>
	),
}));

afterEach(cleanup);

const session = messages.en.common.session;

function renderRoute(status: "lobby" | "cancelled") {
	render(
		<SessionBundleRoute
			bundle={{ session: { status } }}
			title="Quiz"
			shell={(text) => <p>{text}</p>}
			loading="Loading"
			notFound="Gone"
		>
			{() => <p>Waiting room</p>}
		</SessionBundleRoute>,
	);
}

describe("SessionBundleRoute", () => {
	it("shows the waiting room while the game is on", () => {
		renderRoute("lobby");
		expect(screen.getByText("Waiting room")).toBeTruthy();
		expect(screen.queryByText(session.cancelledTitle)).toBeNull();
	});

	it("tells the room the host cancelled, with a way back to the games", () => {
		renderRoute("cancelled");
		expect(screen.queryByText("Waiting room")).toBeNull();
		expect(screen.getByText(session.cancelledTitle)).toBeTruthy();
		expect(screen.getByText(session.cancelledBody)).toBeTruthy();
		const back = screen.getByText(messages.en.common.gameShell.returnToGames);
		expect(back.closest("a")?.getAttribute("href")).toBe("/");
	});
});
