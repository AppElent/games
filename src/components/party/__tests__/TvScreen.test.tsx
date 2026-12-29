// @vitest-environment jsdom
import { avatarSvg, resolveAvatar } from "@arcadeclub/core/avatars";
import { listHitsterPacks } from "@arcadeclub/core/hitster-packs";
import { act, cleanup, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { serverClock } from "#/lib/games/use-presence-now";
import { LocaleProvider } from "#/lib/i18n";

type Ref = Parameters<typeof getFunctionName>[0];

const backend = vi.hoisted(() => ({
	answers: {} as Record<string, unknown>,
	mutation: vi.fn(),
	gameAction: vi.fn(),
	/** The server's time the clock call answers; unset, it never answers. */
	serverNow: undefined as (() => number) | undefined,
}));

vi.mock("convex/react", () => ({
	useQuery: (ref: Ref, args: unknown) =>
		args === "skip" ? undefined : backend.answers[getFunctionName(ref)],
	useMutation: (ref: Ref) => {
		const name = getFunctionName(ref);
		backend.mutation(name);
		const serverNow = backend.serverNow;
		if (name === "reactions:clock" && serverNow) {
			return vi.fn(() => Promise.resolve(serverNow()));
		}
		// Never answers, so the TV's clock keeps the test's own time.
		return vi.fn(() => new Promise(() => {}));
	},
	useConvexConnectionState: () => ({ isWebSocketConnected: true }),
}));
vi.mock("#/lib/games/use-game-action", () => ({
	useGameAction: (...args: unknown[]) => {
		backend.gameAction(...args);
		return { run: vi.fn(), pending: false, error: null };
	},
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, children }: { to: string; children: ReactNode }) => (
		<a href={to}>{children}</a>
	),
}));
vi.mock("qrcode", () => ({
	default: { toDataURL: () => Promise.resolve("data:image/png;base64,") },
}));

import { timelineCardWidth, timelineRows } from "../tv/TvHitster";
import { TvScreen } from "../tv/TvScreen";

const LONG = "Alexandria Konstantinopoulou-Vandenberg!"; // 40 characters
const pack = listHitsterPacks()[0];
const [card1, card2, mystery] = [...pack.cards].sort(
	(a, b) => a.releaseYear - b.releaseYear,
);

const participants = [
	{
		_id: "host",
		displayName: "Eric",
		role: "host",
		avatar: "fox",
		hue: "pink",
	},
	{ _id: "noor", displayName: LONG, role: "player" },
	{ _id: "gone", displayName: "Kicked Kim", role: "player", kickedAt: 1 },
];
const session = {
	_id: "s1",
	status: "active",
	joinCode: "ABC234",
	hostParticipantId: "host",
};

function hitster(state: Record<string, unknown> | null) {
	return {
		session,
		participants,
		state: state && {
			mode: "original",
			packId: pack.id,
			targetCards: 10,
			turnOrder: ["host", "noor"],
			activeIndex: 1,
			roundNumber: 3,
			playbackMode: "hostDevice",
			timelines: [
				{ participantId: "host", cardIds: [card1.id] },
				{ participantId: "noor", cardIds: [card1.id, card2.id] },
			],
			tokens: [],
			stealClaims: [],
			...state,
		},
	};
}

const clockPlayers = [
	...participants,
	{ _id: "sam", displayName: "Sam", role: "player" },
	{ _id: "lea", displayName: "Lea", role: "player" },
];

function clock(state: Record<string, unknown>) {
	backend.answers["sessions:screenByCode"] = {
		sessionId: "s1",
		gameType: "beat-the-clock",
	};
	backend.answers["beatTheClock:getBundle"] = {
		session,
		participants: clockPlayers,
		viewerId: null,
		words: null,
		state: {
			packId: "en",
			locale: "en",
			turnSeconds: 45,
			target: 30,
			teamCount: 2,
			phase: "describing",
			members: [
				{ participantId: "host", team: 0, order: 0 },
				{ participantId: "noor", team: 0, order: 1 },
				{ participantId: "sam", team: 1, order: 2 },
				{ participantId: "lea", team: 1, order: 3 },
			],
			pending: [],
			nextOrder: 4,
			left: [],
			scores: [12, 9],
			cursors: [1, 1],
			round: 2,
			slot: 0,
			turnNumber: 3,
			turn: {
				team: 0,
				describerId: "noor",
				ticks: [true, true, false, false, false],
				flags: ["", "", "", "", ""],
			},
			roundOutcome: "none",
			deadline: Date.now() + 3000,
			paused: false,
			winners: [],
			described: [],
			packWillRepeat: false,
			deckLeft: 40,
			packWillRunLow: false,
			...state,
		},
	};
}

const recap = (extra: Record<string, unknown>) => ({
	roundNumber: 3,
	cardId: mystery.id,
	activeParticipantId: "noor",
	placementCorrect: true,
	tokenChanges: [],
	stealResults: [],
	...extra,
});

function renderTv() {
	return render(
		<LocaleProvider initialLocale="en">
			<TvScreen code="abc234" />
		</LocaleProvider>,
	);
}

function expectReadOnly() {
	// Its one call asks the server's time; it changes nothing.
	for (const [name] of backend.mutation.mock.calls) {
		expect(name).toBe("reactions:clock");
	}
	expect(backend.gameAction).not.toHaveBeenCalled();
	expect(screen.queryAllByRole("button")).toHaveLength(0);
}

describe("TV screen (APP-1234)", () => {
	beforeEach(() => {
		backend.answers = {
			"sessions:screenByCode": { sessionId: "s1", gameType: "hitster" },
			"reactions:recent": [],
		};
		backend.mutation.mockClear();
		backend.gameAction.mockClear();
	});
	afterEach(cleanup);

	it("prints a 40-character name as 20 and leaves kicked players out of the lobby", () => {
		backend.answers["hitster:getBundle"] = hitster({ phase: "lobby" });
		renderTv();
		expect(screen.getByText(LONG.slice(0, 20))).toBeTruthy();
		expect(screen.queryByText(LONG)).toBeNull();
		for (const [label, expected] of [
			["Eric", resolveAvatar("Eric", { avatar: "fox", hue: "pink" })],
			[LONG.slice(0, 20), resolveAvatar(LONG)],
		] as const) {
			const image = screen.getByText(label).parentElement?.querySelector("img");
			expect(image?.getAttribute("src")).toBe(
				"data:image/svg+xml," + encodeURIComponent(avatarSvg(expected)),
			);
		}
		expect(screen.queryByText("Kicked Kim")).toBeNull();
		expect(screen.getByText("Waiting for Eric to start the game")).toBeTruthy();
		expect(screen.getByText("ABC 234")).toBeTruthy();
		expectReadOnly();
	});

	it("shows whose turn it is and where they locked in, and sends nothing", () => {
		backend.answers["hitster:getBundle"] = hitster({
			phase: "nowPlaying",
			pendingGuess: { dropIndex: 1 },
		});
		renderTv();
		const name = LONG.slice(0, 20);
		expect(screen.getByText(`${name}'s turn`)).toBeTruthy();
		expect(screen.getByText(`${name} locked in`)).toBeTruthy();
		expect(screen.getByTestId("tv-gap")).toBeTruthy();
		expect(screen.getByText("Playing on Eric's phone")).toBeTruthy();
		expect(screen.queryByText(mystery.title)).toBeNull();
		expectReadOnly();
	});

	it("follows the gap the active player is considering, outlined until lock-in (APP-2235)", () => {
		backend.answers["hitster:getBundle"] = hitster({
			phase: "nowPlaying",
			roundStartedAt: 300,
			previewGap: { participantId: "noor", turnStartedAt: 300, dropIndex: 0 },
		});
		renderTv();
		const name = LONG.slice(0, 20);
		expect(screen.getByTestId("tv-gap").hasAttribute("data-tentative")).toBe(
			true,
		);
		expect(screen.getByText(`${name} is choosing…`)).toBeTruthy();
		expectReadOnly();
		cleanup();

		backend.answers["hitster:getBundle"] = hitster({
			phase: "nowPlaying",
			roundStartedAt: 300,
			previewGap: { participantId: "noor", turnStartedAt: 300, dropIndex: 0 },
			pendingGuess: { dropIndex: 1 },
		});
		renderTv();
		expect(screen.getByTestId("tv-gap").hasAttribute("data-tentative")).toBe(
			false,
		);
		expect(screen.getByText(`${name} locked in`)).toBeTruthy();
	});

	it("says a wrong placement in words at the reveal", () => {
		backend.answers["hitster:getBundle"] = hitster({
			phase: "reveal",
			lastRecap: {
				roundNumber: 3,
				cardId: mystery.id,
				activeParticipantId: "noor",
				activeRemoved: false,
				placementCorrect: false,
				tokenChanges: [],
				stealResults: [],
			},
		});
		renderTv();
		expect(screen.getByText(`Not quite, ${LONG.slice(0, 20)}`)).toBeTruthy();
		expect(screen.getByText("Wrong spot · no card")).toBeTruthy();
		expect(screen.getByText(mystery.title)).toBeTruthy();
		expectReadOnly();
	});

	it("sets its clock from the server's answer, so a slow TV counts down true", async () => {
		backend.serverNow = () => Date.now() + 5_000;
		try {
			clock({});
			renderTv();
			await act(async () => {});
			expect(backend.mutation).toHaveBeenCalledWith("reactions:clock");
			expect(serverClock.now() - Date.now()).toBeGreaterThanOrEqual(4_000);
		} finally {
			backend.serverNow = undefined;
			const now = Date.now();
			serverClock.sample(now, now, now);
		}
	});

	it("runs Beat the Clock without the words or any control", () => {
		clock({});
		renderTv();
		expect(screen.getByText("2 of 5 guessed")).toBeTruthy();
		expect(screen.getByText("Last seconds")).toBeTruthy();
		expect(screen.getByText("Rockets are refereeing")).toBeTruthy();
		expectReadOnly();
	});

	it("says time is up instead of counting down the describer's grace period", () => {
		clock({ phase: "timeUp", deadline: Date.now() + 10_000 });
		renderTv();
		expect(screen.getByRole("timer").textContent).toBe("Time's up");
		expect(screen.getByText("Time's up for the Comets")).toBeTruthy();
		expect(screen.queryByText("Last seconds")).toBeNull();
		expect(screen.queryByText(/describes for/)).toBeNull();
		expect(screen.queryByText("10")).toBeNull();
	});

	it("calls a level finish a tie, not a win for the first team", () => {
		clock({ phase: "finished", scores: [5, 5], winners: [0, 1] });
		renderTv();
		expect(screen.getByText("Tied at 5")).toBeTruthy();
		expect(screen.queryByText(/win with/)).toBeNull();
	});

	it("leaves a kicked player off the team columns in the clock lobby", () => {
		clock({
			phase: "lobby",
			turn: undefined,
			members: [
				{ participantId: "host", team: 0, order: 0 },
				{ participantId: "gone", team: 0, order: 1 },
				{ participantId: "sam", team: 1, order: 2 },
				{ participantId: "lea", team: 1, order: 3 },
			],
		});
		renderTv();
		expect(screen.getByText("Sam")).toBeTruthy();
		expect(screen.queryByText("Kicked Kim")).toBeNull();
	});

	it("does not call a right spot with a wrong answer a win in Pro", () => {
		backend.answers["hitster:getBundle"] = hitster({
			mode: "pro",
			phase: "reveal",
			lastRecap: recap({ artistCorrect: false, titleCorrect: true }),
		});
		renderTv();
		const name = LONG.slice(0, 20);
		expect(
			screen.getByText(`Right spot, ${name}, but the answer missed`),
		).toBeTruthy();
		expect(
			screen.getByText("Right spot · answer missed · no card"),
		).toBeTruthy();
		expect(screen.queryByText(`${name} got it!`)).toBeNull();
	});

	it("celebrates only the card the player actually won", () => {
		backend.answers["hitster:getBundle"] = hitster({
			mode: "pro",
			phase: "reveal",
			timelines: [
				{ participantId: "host", cardIds: [card1.id] },
				{ participantId: "noor", cardIds: [card1.id, card2.id, mystery.id] },
			],
			lastRecap: recap({
				artistCorrect: true,
				titleCorrect: true,
				cardWonByParticipantId: "noor",
			}),
		});
		renderTv();
		expect(screen.getByText(`${LONG.slice(0, 20)} got it!`)).toBeTruthy();
		expect(screen.getByText("Right spot · +1 card")).toBeTruthy();
	});

	it("names the next player still in the room, skipping a kicked seat", () => {
		backend.answers["hitster:getBundle"] = hitster({
			phase: "reveal",
			turnOrder: ["host", "gone", "noor"],
			activeIndex: 0,
			timelines: [
				{ participantId: "host", cardIds: [card1.id] },
				{ participantId: "gone", cardIds: [card1.id] },
				{ participantId: "noor", cardIds: [card1.id, card2.id] },
			],
			lastRecap: recap({
				activeParticipantId: "host",
				placementCorrect: false,
			}),
		});
		renderTv();
		expect(
			screen.getByText(`Eric has 1 of 10 cards. Next: ${LONG.slice(0, 20)}.`),
		).toBeTruthy();
	});

	it("says a kicked player's turn is over instead of showing them choosing", () => {
		backend.answers["hitster:getBundle"] = hitster({
			phase: "nowPlaying",
			turnOrder: ["host", "gone", "noor"],
			activeIndex: 1,
			timelines: [
				{ participantId: "host", cardIds: [card1.id] },
				{ participantId: "gone", cardIds: [card1.id] },
				{ participantId: "noor", cardIds: [card1.id, card2.id] },
			],
		});
		renderTv();
		expect(
			screen.getByText("Kicked Kim was removed from the room."),
		).toBeTruthy();
		expect(screen.queryByText("Kicked Kim is choosing…")).toBeNull();
	});

	it("shows the winning song at game over", () => {
		backend.answers["hitster:getBundle"] = hitster({
			phase: "finished",
			winnerParticipantId: "noor",
			lastRecap: recap({ cardWonByParticipantId: "noor" }),
		});
		renderTv();
		expect(screen.getByText("The last song")).toBeTruthy();
		expect(screen.getByText(mystery.title)).toBeTruthy();
		expect(screen.getByText(String(mystery.releaseYear))).toBeTruthy();
	});

	it("says the room closed for a code with no room", () => {
		backend.answers["sessions:screenByCode"] = null;
		renderTv();
		expect(screen.getByText("This room has closed.")).toBeTruthy();
		// A closed room shows no reactions, so it never asks the server's time.
		expect(backend.mutation).not.toHaveBeenCalledWith("reactions:clock");
		expect(
			screen
				.getByRole("link", { name: "Show another room" })
				.getAttribute("href"),
		).toBe("/tv");
	});

	it("shrinks the year cards so every timeline length fits the screen", () => {
		const boxes = [
			{ width: 40, height: 19, gapShare: 0.6 },
			{ width: 55.5, height: 19, gapShare: 0.6 },
			{ width: 55.5, height: 21, big: { width: 9.4, height: 10.6 } },
		];
		for (const box of boxes) {
			expect(timelineCardWidth({ ...box, cards: 3 })).toBe(6.25);
			for (let cards = 1; cards <= 20; cards += 1) {
				const w = timelineCardWidth({ ...box, cards });
				const rows = timelineRows({ ...box, cards }, w);
				const tall = Math.max(box.big?.height ?? 0, w * 1.25);
				expect(tall + (rows - 1) * (w * 1.25 + 0.5)).toBeLessThanOrEqual(
					box.height,
				);
				// A real flex-wrap: lay out the cards and the gap or big card
				// in every position and count the rows they take.
				for (let at = 0; at <= cards; at += 1) {
					// Widths rounded up to 1/64 px at a 3120 px wide screen.
					const px = (units: number) => Math.ceil(units * 52 * 64) / 64 / 52;
					const items = Array.from({ length: cards }, () => px(w));
					if (box.gapShare) items.splice(at, 0, px(w * box.gapShare));
					if (box.big) items.splice(at, 0, px(box.big.width));
					let used = 0;
					let laid = 1;
					for (const item of items) {
						const next = used === 0 ? item : used + px(0.5) + item;
						if (next > box.width + 1e-9) {
							laid += 1;
							used = item;
						} else used = next;
					}
					expect(laid).toBeLessThanOrEqual(rows);
				}
			}
		}
	});
});
