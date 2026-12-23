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

	it("skips reactions whose two seconds ran out before they arrived (a reconnect)", () => {
		vi.useFakeTimers();
		const now = Date.now();
		const view = render(<Harness rows={[]} />);
		view.rerender(<Harness rows={[row("stale", now - 60_000)]} />);
		expect(screen.queryAllByTestId("reaction-bubble")).toHaveLength(0);
	});

	it("keeps a late arrival only for the rest of its two seconds", () => {
		vi.useFakeTimers();
		const now = Date.now();
		const view = render(<Harness rows={[]} />);
		view.rerender(<Harness rows={[row("late", now - 1500)]} />);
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
});
