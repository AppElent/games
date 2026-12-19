// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import {
	type HitsterBundle,
	HitsterScoreboard,
	RecapPanel,
} from "./HitsterBits";

const bundle = {
	session: { _id: "session-1", hostParticipantId: "Ann" },
	participants: [
		{ _id: "Ann", displayName: "Ann", role: "host" },
		{ _id: "Bob", displayName: "Bob", role: "player", kickedAt: 1 },
	],
	state: {
		mode: "original",
		packId: "normal",
		phase: "reveal",
		targetCards: 10,
		turnOrder: ["Ann", "Bob"],
		activeIndex: 1,
		roundNumber: 2,
		timelines: [
			{ participantId: "Ann", cardIds: ["a"] },
			{ participantId: "Bob", cardIds: ["b", "c"] },
		],
		tokens: [],
		stealClaims: [],
		lastRecap: {
			roundNumber: 2,
			cardId: "missing",
			activeParticipantId: "Bob",
			activeRemoved: true,
			placementCorrect: false,
			tokenChanges: [],
			stealResults: [],
		},
	},
} as unknown as HitsterBundle;

function renderEn(node: React.ReactNode) {
	return render(<LocaleProvider initialLocale="en">{node}</LocaleProvider>);
}

describe("Music Timeline bits (APP-1858)", () => {
	afterEach(cleanup);

	it("leaves a removed player out of the standings", () => {
		renderEn(<HitsterScoreboard bundle={bundle} />);
		expect(screen.getByText("Ann")).toBeTruthy();
		expect(screen.queryByText("Bob")).toBeNull();
	});

	it("says the removed active player was removed, not that they placed wrong", () => {
		renderEn(<RecapPanel bundle={bundle} />);
		expect(screen.getByText("Bob was removed from the room.")).toBeTruthy();
		expect(screen.getByText("Nobody wins the card.")).toBeTruthy();
		expect(screen.queryByText(/placement/)).toBeNull();
	});
});
