// @vitest-environment jsdom
import { avatarSvg, resolveAvatar } from "@arcadeclub/core/avatars";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { serverClock } from "#/lib/games/use-presence-now";
import {
	ReactionOverlay,
	type ReactionRow,
	useArrivingReactions,
} from "../ReactionOverlay";

function Harness({ rows }: { rows: ReactionRow[] | undefined }) {
	const bubbles = useArrivingReactions(rows);
	return (
		<ReactionOverlay
			bubbles={bubbles}
			who={() => ({ name: "Noor", label: "Noor" })}
			scale="tv"
		/>
	);
}

const row = (id: string, sentAt: number): ReactionRow => ({
	_id: id,
	participantId: "p1",
	emoji: "🔥",
	sentAt,
});

describe("reaction overlay (APP-1234)", () => {
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});

	it("animates only reactions that arrive after the first load, and drops them after 2s", () => {
		vi.useFakeTimers();
		const now = Date.now();
		const view = render(<Harness rows={undefined} />);
		view.rerender(
			<Harness rows={[row("old-2", now - 1), row("old-1", now - 2)]} />,
		);
		expect(screen.queryAllByTestId("reaction-bubble")).toHaveLength(0);

		view.rerender(
			<Harness
				rows={[row("new-1", now), row("old-2", now - 1), row("old-1", now - 2)]}
			/>,
		);
		expect(screen.getAllByTestId("reaction-bubble")).toHaveLength(1);

		act(() => {
			vi.advanceTimersByTime(2000);
		});
		expect(screen.queryAllByTestId("reaction-bubble")).toHaveLength(0);
	});

	it("shows a live arrival for the full two seconds on a clock 5 s fast", () => {
		vi.useFakeTimers();
		const now = Date.now();
		// The heartbeat taught the clock this device runs 5 s ahead.
		serverClock.sample(now, now - 5000, now);
		try {
			const view = render(<Harness rows={[]} />);
			view.rerender(<Harness rows={[row("live", now - 5000)]} />);
			expect(screen.getAllByTestId("reaction-bubble")).toHaveLength(1);
			act(() => {
				vi.advanceTimersByTime(1999);
			});
			expect(screen.getAllByTestId("reaction-bubble")).toHaveLength(1);
			act(() => {
				vi.advanceTimersByTime(1);
			});
			expect(screen.queryAllByTestId("reaction-bubble")).toHaveLength(0);
		} finally {
			const at = Date.now();
			serverClock.sample(at, at, at);
		}
	});

	it("skips reactions a reconnect or a wake brings back after their two seconds ran out", () => {
		vi.useFakeTimers();
		const now = Date.now();
		const view = render(<Harness rows={[]} />);
		view.rerender(
			<Harness rows={[row("live", now), row("stale", now - 60_000)]} />,
		);
		expect(screen.getAllByTestId("reaction-bubble")).toHaveLength(1);
	});

	it("keeps a late arrival only for the rest of its two seconds", () => {
		vi.useFakeTimers();
		const view = render(<Harness rows={[]} />);
		view.rerender(<Harness rows={[row("late", Date.now() - 1500)]} />);
		expect(screen.getAllByTestId("reaction-bubble")).toHaveLength(1);
		act(() => {
			vi.advanceTimersByTime(500);
		});
		expect(screen.queryAllByTestId("reaction-bubble")).toHaveLength(0);
	});

	it("never shows more than six at once", () => {
		const now = Date.now();
		const view = render(<Harness rows={[]} />);
		const rows = Array.from({ length: 8 }, (_, i) =>
			row(`r${i}`, now - 8 + i),
		).reverse();
		view.rerender(<Harness rows={rows} />);
		expect(screen.getAllByTestId("reaction-bubble")).toHaveLength(6);
	});

	it("draws the bubbles on the page body, outside the room's blurred tray", () => {
		render(
			<div data-testid="tray" className="backdrop-blur-sm">
				<ReactionOverlay
					bubbles={[{ ...row("r1", Date.now()), left: 10 }]}
					who={() => ({
						name: "Noor",
						label: "Noor",
						avatar: "cat",
						hue: "green",
					})}
					scale="room"
				/>
			</div>,
		);
		const bubble = screen.getByTestId("reaction-bubble");
		expect(bubble.querySelector("img")?.getAttribute("src")).toBe(
			"data:image/svg+xml," +
				encodeURIComponent(
					avatarSvg(resolveAvatar("Noor", { avatar: "cat", hue: "green" })),
				),
		);
		expect(screen.getByTestId("tray").contains(bubble)).toBe(false);
		expect(bubble.closest(".party-bubbles")?.parentElement).toBe(document.body);
	});

	it("keeps the TV's bubbles inside the TV screen, where its size unit lives", () => {
		render(
			<div data-testid="tv" className="tv-screen">
				<ReactionOverlay
					bubbles={[{ ...row("r1", Date.now()), left: 10 }]}
					who={() => ({ name: "Noor", label: "Noor" })}
					scale="tv"
				/>
			</div>,
		);
		expect(
			screen.getByTestId("tv").contains(screen.getByTestId("reaction-bubble")),
		).toBe(true);
	});
	it("keeps the TV lobby's bubbles clear of the join card and its QR code", () => {
		const bubbles = [{ ...row("r1", Date.now()), left: 10 }];
		const who = () => ({ name: "Noor", label: "Noor" });
		const view = render(
			<ReactionOverlay
				bubbles={bubbles}
				who={who}
				scale="tv"
				clearOfJoinCard
			/>,
		);
		const layer = () =>
			screen.getByTestId("reaction-bubble").closest(".party-bubbles");
		expect(layer()?.getAttribute("data-clear")).toBe("join-card");
		view.rerender(<ReactionOverlay bubbles={bubbles} who={who} scale="tv" />);
		expect(layer()?.hasAttribute("data-clear")).toBe(false);
	});
});
