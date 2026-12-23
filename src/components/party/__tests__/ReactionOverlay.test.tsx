// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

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

	it("shows a live arrival for the full two seconds, whatever this clock says", () => {
		vi.useFakeTimers();
		const now = Date.now();
		const view = render(<Harness rows={[]} />);
		// This device runs 5 s ahead of the server, so the row looks old.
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
	});

	it("skips reactions a reconnect brings back after their two seconds ran out", () => {
		vi.useFakeTimers();
		// This device runs 5 s ahead; a live reaction teaches it the gap.
		const now = Date.now();
		const view = render(<Harness rows={[]} />);
		view.rerender(<Harness rows={[row("live", now - 5000)]} />);
		act(() => {
			vi.advanceTimersByTime(2000);
		});
		// A reconnect brings back one sent a minute ago, while this tab was away.
		const later = Date.now();
		view.rerender(
			<Harness
				rows={[row("stale", later - 65_000), row("live", now - 5000)]}
			/>,
		);
		expect(screen.queryAllByTestId("reaction-bubble")).toHaveLength(0);
		// A live one after that still gets its full two seconds.
		view.rerender(<Harness rows={[row("next", later - 5000)]} />);
		expect(screen.getAllByTestId("reaction-bubble")).toHaveLength(1);
	});

	it("keeps a reconnect's late arrival only for the rest of its two seconds", () => {
		vi.useFakeTimers();
		const now = Date.now();
		const view = render(<Harness rows={[]} />);
		view.rerender(<Harness rows={[row("live", now)]} />);
		act(() => {
			vi.advanceTimersByTime(2000);
		});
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
					who={() => ({ name: "Noor", label: "Noor" })}
					scale="room"
				/>
			</div>,
		);
		const bubble = screen.getByTestId("reaction-bubble");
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
});
