// @vitest-environment jsdom
import { messages } from "@arcadeclub/core/messages";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import { CardTableScreen } from "../CardTableScreen";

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
vi.mock("#/components/games/ReconnectingBanner", () => ({
	ReconnectingBanner: () => null,
}));
vi.mock("../useCardTable", () => ({
	useCardTable: () => ({
		loading: false,
		table: {
			session: { title: "Table", joinCode: "ABCD", status: "cancelled" },
			gameId: "pesten",
			status: "lobby",
			seats: [],
			you: null,
			isHost: false,
			view: null,
		},
	}),
}));

afterEach(cleanup);

describe("CardTableScreen", () => {
	it("tells a waiting player the host cancelled, instead of the lobby", () => {
		render(<CardTableScreen sessionId={"session-1" as Id<"gameSessions">} />);

		const session = messages.en.common.session;
		expect(screen.getByText(session.cancelledTitle)).toBeTruthy();
		expect(screen.getByText(session.cancelledBody)).toBeTruthy();
		expect(
			screen.getByText(messages.en.common.gameShell.returnToGames),
		).toBeTruthy();
		expect(screen.queryByText("ABCD")).toBeNull();
	});
});
