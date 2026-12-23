// @vitest-environment jsdom
import { avatarSvg, resolveAvatar } from "@arcadeclub/core/avatars";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { SessionReport } from "../SessionReports";

vi.mock("convex/react", () => ({ useQuery: () => undefined }));

afterEach(cleanup);

describe("SessionReport scoreboard", () => {
	it("shows each player's avatar next to their name", () => {
		const { container } = render(
			<LocaleProvider initialLocale="en">
				<SessionReport
					session={{ _id: "s1" as never, gameType: "yatzy" as never }}
					participants={[
						{
							_id: "p1",
							displayName: "Anna",
							role: "player",
							avatar: "fox",
							hue: "pink",
						},
					]}
				/>
			</LocaleProvider>,
		);
		expect(screen.getByText("Anna")).toBeTruthy();
		const image = container.querySelector("li img");
		expect(image?.getAttribute("src")).toBe(
			`data:image/svg+xml,${encodeURIComponent(
				avatarSvg(resolveAvatar("Anna", { avatar: "fox", hue: "pink" })),
			)}`,
		);
	});
});
