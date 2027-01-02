// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import QRCode from "qrcode";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { AddFriendDialog } from "../AddFriendDialog";

const calls = { sendRequest: vi.fn(), ensureFriendLink: vi.fn() };
vi.mock("convex/react", () => ({
	useMutation: (ref: never) =>
		getFunctionName(ref) === "friends:sendRequest"
			? calls.sendRequest
			: calls.ensureFriendLink,
}));
const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@clerk/react", () => ({
	useUser: () => ({ user: { id: "user_ada", firstName: "Ada" } }),
}));

const ADA = "jd7a5k1m9x3c8v2b6n4q0w5e7r1t3y9u";

function open(code: string | null = "K7QM2X", onClose = vi.fn()) {
	render(
		<LocaleProvider initialLocale="en">
			<AddFriendDialog
				code={code}
				playerId={code ? ADA : null}
				onClose={onClose}
			/>
		</LocaleProvider>,
	);
}

function send(code: string) {
	fireEvent.change(screen.getByLabelText("Their code"), {
		target: { value: code },
	});
	fireEvent.click(screen.getByRole("button", { name: "Send request" }));
}

describe("AddFriendDialog", () => {
	afterEach(() => {
		cleanup();
		calls.sendRequest.mockReset();
		calls.ensureFriendLink.mockReset();
		navigate.mockReset();
	});

	it("opens the friend page for a pasted link that names its sharer, sending nothing", () => {
		const BO = "k57b2n8m4q6w1e3r5t7y9u0i2o4p6a8s";
		const onClose = vi.fn();
		open("K7QM2X", onClose);
		fireEvent.change(screen.getByLabelText("Their code"), {
			target: { value: ` https://arcade.test/friend?code=wx2yz3&from=${BO} ` },
		});
		expect(onClose).toHaveBeenCalled();
		expect(navigate).toHaveBeenCalledWith({
			to: "/friend",
			search: { code: "WX2YZ3", from: BO },
		});
		expect(calls.sendRequest).not.toHaveBeenCalled();
	});

	it("shows the account's code spaced for reading aloud", () => {
		open();
		expect(screen.getByText("K7Q M2X")).toBeTruthy();
		expect(calls.ensureFriendLink).not.toHaveBeenCalled();
	});

	it("shows the friend link, naming the sharer, as a QR code to scan", async () => {
		const encode = vi.spyOn(QRCode, "toString");
		open();
		const qr = await screen.findByRole("img", {
			name: "QR code of your friend link",
		});
		const svg = decodeURIComponent(qr.getAttribute("src") ?? "");
		expect(svg).toContain("<svg");
		expect(encode).toHaveBeenCalledWith(
			`${window.location.origin}/friend?code=K7QM2X&from=${ADA}`,
			expect.anything(),
		);
		encode.mockRestore();
	});

	it("makes a code for an account that has none", async () => {
		calls.ensureFriendLink.mockResolvedValue({ code: "ABCDEF", playerId: ADA });
		open(null);
		await screen.findByText("ABC DEF");
		expect(calls.ensureFriendLink).toHaveBeenCalledWith({ displayName: "Ada" });
	});

	it("sends a typed code however it was written", async () => {
		calls.sendRequest.mockResolvedValue("sent");
		open();
		send("wx2-yz3");
		await screen.findByText("Request sent to WX2 YZ3.");
		expect(calls.sendRequest).toHaveBeenCalledWith({
			code: "WX2YZ3",
			displayName: "Ada",
		});
	});

	it("takes a pasted code with spaces around it", async () => {
		calls.sendRequest.mockResolvedValue("sent");
		open();
		// A browser length limit would cut " K7Q M2X " before it is normalized.
		expect(screen.getByLabelText("Their code").hasAttribute("maxlength")).toBe(
			false,
		);
		send(" WX2 YZ3 ");
		await screen.findByText("Request sent to WX2 YZ3.");
		expect(calls.sendRequest).toHaveBeenCalledWith({
			code: "WX2YZ3",
			displayName: "Ada",
		});
	});

	it("keeps the caret in place when it refuses a seventh character", () => {
		open();
		const field = screen.getByLabelText("Their code") as HTMLInputElement;
		fireEvent.change(field, { target: { value: "WX2YZ3" } });
		expect(field.value).toBe("WX2 YZ3");
		// Typing `A` at the start: the browser puts it there, caret after it.
		fireEvent.change(field, {
			target: { value: "AWX2 YZ3", selectionStart: 1, selectionEnd: 1 },
		});
		expect(field.value).toBe("WX2 YZ3");
		expect([field.selectionStart, field.selectionEnd]).toEqual([0, 0]);
		// So a following Backspace, at the start, deletes nothing.
		const at = field.selectionStart ?? 0;
		const backspaced =
			at > 0 ? field.value.slice(0, at - 1) + field.value.slice(at) : null;
		expect(backspaced).toBeNull();
		// A refused paste over a selection keeps that selection, even when the
		// paste starts like the text it replaces.
		field.setSelectionRange(4, 7);
		fireEvent(field, new InputEvent("beforeinput", { bubbles: true }));
		fireEvent.change(field, {
			target: { value: "WX2 YAAA", selectionStart: 8, selectionEnd: 8 },
		});
		expect(field.value).toBe("WX2 YZ3");
		expect([field.selectionStart, field.selectionEnd]).toEqual([4, 7]);
		// A pasted link to the same code is taken, not refused: the selection
		// it replaced is not put back.
		const link = "https://arcade.test/friend?code=wx2yz3";
		fireEvent.change(field, {
			target: {
				value: link,
				selectionStart: link.length,
				selectionEnd: link.length,
			},
		});
		expect(field.value).toBe("WX2 YZ3");
		expect(field.selectionStart).toBe(field.selectionEnd);
	});

	it("takes the code from a pasted friend link, but not from a join link", async () => {
		calls.sendRequest.mockResolvedValue("sent");
		open();
		const field = screen.getByLabelText("Their code") as HTMLInputElement;
		fireEvent.change(field, {
			target: { value: " https://arcade.test/join?code=WX2YZ3 " },
		});
		expect(field.value).toBe("");
		send(" https://arcade.test/friend?code=wx2yz3 ");
		expect(field.value).toBe("WX2 YZ3");
		await screen.findByText("Request sent to WX2 YZ3.");
		expect(calls.sendRequest).toHaveBeenCalledWith({
			code: "WX2YZ3",
			displayName: "Ada",
		});
	});

	it("says when nobody has the code, and refuses a short one without asking", async () => {
		calls.sendRequest.mockResolvedValue("unknown");
		open();
		send("WX2YZ3");
		await screen.findByText("No player has that code. Check it and try again.");
		send("WX2");
		expect(
			screen.getByText("A friend code has 6 letters or numbers."),
		).toBeTruthy();
		expect(calls.sendRequest).toHaveBeenCalledTimes(1);
	});

	it("says when a friends list is full", async () => {
		calls.sendRequest.mockResolvedValue("full");
		open();
		send("WX2YZ3");
		await screen.findByText(
			"Your list or theirs is full: a list holds up to 200 friends and 200 requests.",
		);
	});

	it("shows the hourly limit from the server", async () => {
		calls.sendRequest.mockRejectedValue(
			Object.assign(new Error("x"), { data: { code: "friendCodeTooMany" } }),
		);
		open();
		send("WX2YZ3");
		await screen.findByText(
			"Too many friend codes tried. Try again in an hour.",
		);
	});
});
