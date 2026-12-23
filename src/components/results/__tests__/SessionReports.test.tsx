// @vitest-environment jsdom
import { avatarSvg, resolveAvatar } from "@arcadeclub/core/avatars";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { SessionReport } from "../SessionReports";

vi.mock("convex/react", () => ({ useQuery: () => undefined }));

afterEach(cleanup);

describe("SessionReport scoreboard", () => {
	it("lists who played a table, the computer too, with their avatars", () => {
		const { container } = render(
			<LocaleProvider initialLocale="en">
				<SessionReport
					session={{ _id: "s1" as never, gameType: "dice-games" }}
					participants={[]}
					players={[
						{ participantId: "p1", name: "Noor", avatar: "fox", hue: "pink" },
						{ participantId: null, name: "Anna", avatar: null, hue: null },
					]}
				/>
			</LocaleProvider>,
		);
		expect(screen.getByText("Noor")).toBeTruthy();
		expect(screen.getByText("Anna")).toBeTruthy();
		const image = container.querySelector("li img");
		expect(image?.getAttribute("src")).toBe(
			`data:image/svg+xml,${encodeURIComponent(
				avatarSvg(resolveAvatar("Noor", { avatar: "fox", hue: "pink" })),
			)}`,
		);
	});
});
