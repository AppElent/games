// @vitest-environment jsdom
import { MAX_PLAYER_NAME_LENGTH } from "@arcadeclub/core/sessions";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { Route } from "#/routes/join";

let user: { firstName: string } | null = null;
vi.mock("@clerk/react", () => ({ useUser: () => ({ user }) }));
const join = vi.fn(async () => null);
vi.mock("#/lib/games/join", () => ({ useJoinSession: () => join }));

const FITS = "x".repeat(MAX_PLAYER_NAME_LENGTH - 2);

function nameField() {
	vi.spyOn(Route, "useSearch").mockReturnValue({ code: "ABC123" });
	const JoinPage = Route.options.component;
	if (!JoinPage) {
		throw new Error("The join route has no component.");
	}
	render(
		<LocaleProvider initialLocale="en">
			<JoinPage />
		</LocaleProvider>,
	);
	return screen.getByLabelText<HTMLInputElement>("Display name");
}

describe("the join page's name field", () => {
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
		join.mockClear();
		user = null;
	});

	it("drops a flag across the limit whole, and joins under that name", () => {
		const field = nameField();
		// A native limit would cut the flag in half before the page sees it.
		expect(field.maxLength).toBe(-1);
		fireEvent.change(field, { target: { value: `${FITS}🇳🇱` } });
		expect(field.value).toBe(FITS);
		fireEvent.click(screen.getByRole("button", { name: "Join" }));
		expect(join).toHaveBeenCalledWith(expect.objectContaining({ name: FITS }));
	});

	it("stops at the limit", () => {
		const field = nameField();
		fireEvent.change(field, { target: { value: "x".repeat(40) } });
		expect(field.value).toBe("x".repeat(MAX_PLAYER_NAME_LENGTH));
	});

	it("keeps the space typed before the next word", () => {
		const field = nameField();
		fireEvent.change(field, { target: { value: "Anna " } });
		expect(field.value).toBe("Anna ");
	});

	it("cuts a prefilled first name the same way", () => {
		user = { firstName: `${FITS}🇳🇱` };
		expect(nameField().value).toBe(FITS);
	});
});
