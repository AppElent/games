// @vitest-environment jsdom
import { avatarSvg, resolveAvatar } from "@arcadeclub/core/avatars";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { SessionReport } from "../SessionReports";

vi.mock("convex/react", () => ({ useQuery: () => undefined }));

afterEach(cleanup);

describe("SessionReport scoreboard", () => {
	it.each([2, 3, 4])(
		"shows %i teams in order with former players separate",
		(count) => {
			const names = ["Ava", "Bo", "Cal", "Dee"].slice(0, count);
			render(
				<LocaleProvider initialLocale="en">
					<SessionReport
						session={{ _id: "s" as never, gameType: "beat-the-clock" }}
						participants={[]}
						players={[...names, "Eli", "Quinn"].reverse().map((name) => ({
							name,
							participantId: name,
							won: ["Ava", "Bo"].includes(name),
							avatar: null,
							hue: null,
						}))}
						clockTeams={names.map((name, i) =>
							i === 0 ? [name, "Eli"] : [name, "Eli", name],
						)}
					/>
				</LocaleProvider>,
			);
			expect(
				screen
					.getAllByRole("heading", { level: 3 })
					.map((node) => node.parentElement?.textContent),
			).toEqual([
				...[
					"CometsAvaWonEli",
					"RocketsBoWon",
					"MeteorsCal",
					"SatellitesDee",
				].slice(0, count),
				"Team unknownQuinn",
			]);
		},
	);
	it("lists who played a table in seat order, the computer too, and marks who won", () => {
		const { container } = render(
			<LocaleProvider initialLocale="en">
				<SessionReport
					session={{ _id: "s1" as never, gameType: "dice-games" }}
					participants={[]}
					players={[
						{
							participantId: "p1",
							name: "Noor",
							avatar: "fox",
							hue: "pink",
							won: false,
						},
						{
							participantId: null,
							name: "Anna",
							avatar: null,
							hue: null,
							won: true,
						},
					]}
				/>
			</LocaleProvider>,
		);
		const rows = screen.getAllByRole("listitem");
		expect(rows.map((row) => row.textContent)).toEqual(["Noor", "AnnaWon"]);
		expect(screen.queryByText(/pts/)).toBeNull();
		const image = container.querySelector("li img");
		expect(image?.getAttribute("src")).toBe(
			`data:image/svg+xml,${encodeURIComponent(
				avatarSvg(resolveAvatar("Noor", { avatar: "fox", hue: "pink" })),
			)}`,
		);
	});
});
