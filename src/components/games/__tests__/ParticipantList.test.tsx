// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { type ListedParticipant, ParticipantList } from "../ParticipantList";

const row = (
	displayName: string,
	extra: Partial<ListedParticipant>,
): ListedParticipant => ({
	_id: displayName as ListedParticipant["_id"],
	displayName,
	role: "player",
	...extra,
});

function rowText(name: string) {
	return screen.getByText(name).closest("li")?.textContent;
}

describe("ParticipantList", () => {
	afterEach(cleanup);

	it("labels hosts by role, even a former host still holding the host seat (APP-1858)", () => {
		render(
			<LocaleProvider initialLocale="en">
				<ParticipantList
					participants={[
						row("Ann", { seat: "host" }),
						row("Bob", { role: "host", seat: "host" }),
						row("Cas", { role: "host" }),
						row("Dee", { seat: "X" }),
					]}
				/>
			</LocaleProvider>,
		);
		expect(rowText("Ann")).toBe("AnnPlayer");
		expect(rowText("Bob")).toBe("BobHost");
		expect(rowText("Cas")).toBe("CasHost");
		expect(rowText("Dee")).toBe("DeeX");
	});
});
