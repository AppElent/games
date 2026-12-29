// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionButton, FOCUS_HOME } from "../ActionButton";

function row(props: {
	shown: boolean;
	pending?: boolean;
	onClick?: () => void;
}) {
	return (
		<div>
			<p tabIndex={-1} {...FOCUS_HOME}>
				Your turn
			</p>
			<div>
				{props.shown ? (
					<ActionButton pending={props.pending} onClick={props.onClick}>
						Draw
					</ActionButton>
				) : null}
			</div>
		</div>
	);
}

// The focus move waits for React to finish removing the button.
const settle = () => act(async () => {});

describe("ActionButton", () => {
	afterEach(cleanup);

	it("stays focused and refuses clicks while its move is pending", () => {
		const onClick = vi.fn();
		const { rerender } = render(row({ shown: true, onClick }));
		const button = screen.getByRole("button", { name: "Draw" });
		button.focus();
		rerender(row({ shown: true, pending: true, onClick }));
		expect(button.getAttribute("aria-disabled")).toBe("true");
		expect(button.hasAttribute("disabled")).toBe(false);
		expect(document.activeElement).toBe(button);
		fireEvent.click(button);
		expect(onClick).not.toHaveBeenCalled();
	});

	it("hands focus to the focus home when it disappears with focus", async () => {
		const { rerender } = render(row({ shown: true }));
		screen.getByRole("button", { name: "Draw" }).focus();
		rerender(row({ shown: false }));
		await settle();
		expect(document.activeElement).toBe(screen.getByText("Your turn"));
	});

	it("leaves focus alone when it disappears without focus", async () => {
		const { rerender } = render(
			<>
				<button type="button">Elsewhere</button>
				{row({ shown: true })}
			</>,
		);
		screen.getByText("Elsewhere").focus();
		rerender(
			<>
				<button type="button">Elsewhere</button>
				{row({ shown: false })}
			</>,
		);
		await settle();
		expect(document.activeElement).toBe(screen.getByText("Elsewhere"));
	});
});
