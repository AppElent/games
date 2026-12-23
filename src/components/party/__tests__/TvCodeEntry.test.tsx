// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { getFunctionName } from "convex/server";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";

const rooms = vi.hoisted(() => ({
	known: { ABC234: { sessionId: "s1", gameType: "hitster" } } as Record<
		string,
		unknown
	>,
	asked: [] as string[],
}));
const navigate = vi.hoisted(() => vi.fn(() => Promise.resolve()));

vi.mock("convex/react", () => ({
	useQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
		if (args === "skip") return undefined;
		expect(getFunctionName(ref)).toBe("sessions:screenByCode");
		const code = (args as { joinCode: string }).joinCode;
		rooms.asked.push(code);
		return rooms.known[code] ?? null;
	},
	useMutation: () => {
		throw new Error("/tv sends nothing");
	},
}));
vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => navigate,
}));

import { TvCodeEntry } from "../tv/TvCodeEntry";

function renderEn(node: ReactNode) {
	return render(<LocaleProvider initialLocale="en">{node}</LocaleProvider>);
}

function type(value: string) {
	const input = screen.getByLabelText("Room code") as HTMLInputElement;
	act(() => {
		fireEvent.change(input, { target: { value } });
	});
	return input;
}

describe("/tv code entry (APP-1234)", () => {
	afterEach(() => {
		cleanup();
		navigate.mockClear();
		rooms.asked = [];
	});

	it("takes lower case and looks the room up once all six are in", () => {
		renderEn(<TvCodeEntry />);
		type("abc2");
		expect(rooms.asked).toEqual([]);
		type("abc234");
		expect(rooms.asked).toContain("ABC234");
		expect(navigate).toHaveBeenCalledWith({
			to: "/room/$code/screen",
			params: { code: "ABC234" },
		});
	});

	it("keeps an unknown code and the focus, and says there is no room", () => {
		renderEn(<TvCodeEntry />);
		const input = type("zzz999");
		expect(screen.getByRole("alert").textContent).toBe(
			"No room with that code",
		);
		expect(screen.getByText(/No room with code ZZZ 999/)).toBeTruthy();
		expect(input.value).toBe("ZZZ999");
		expect(document.activeElement).toBe(input);
		expect(input.getAttribute("aria-invalid")).toBe("true");
		expect(navigate).not.toHaveBeenCalled();
	});
});
