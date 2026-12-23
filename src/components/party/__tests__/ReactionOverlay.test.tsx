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
		const view = render(<Harness rows={undefined} />);
		view.rerender(<Harness rows={[row("old-2", 2), row("old-1", 1)]} />);
		expect(screen.queryAllByTestId("reaction-bubble")).toHaveLength(0);

		view.rerender(
			<Harness rows={[row("new-1", 3), row("old-2", 2), row("old-1", 1)]} />,
		);
		expect(screen.getAllByTestId("reaction-bubble")).toHaveLength(1);

		act(() => {
			vi.advanceTimersByTime(2000);
		});
		expect(screen.queryAllByTestId("reaction-bubble")).toHaveLength(0);
	});

	it("never shows more than six at once", () => {
		const view = render(<Harness rows={[]} />);
		const rows = Array.from({ length: 8 }, (_, i) => row(`r${i}`, i)).reverse();
		view.rerender(<Harness rows={rows} />);
		expect(screen.getAllByTestId("reaction-bubble")).toHaveLength(6);
	});
});
