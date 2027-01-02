import { listHitsterPacks } from "@arcadeclub/core/hitster-packs";
import { messages } from "@arcadeclub/core/messages";
import { SEAT_SILENT_AFTER_MS } from "@arcadeclub/core/presence";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { useConvexConnectionState } from "convex/react";
import { getFunctionName } from "convex/server";
import {
	AccessibilityInfo,
	Alert,
	PanResponder,
	type PanResponderGestureState,
} from "react-native";
import { renderScreen } from "../../../../test/render-screen";
import { useQuery } from "../../../convex/query-cache";
import * as avatars from "../../profile/avatar/avatar";
import { findSeat, rememberSeat } from "../../sessions/session-seats";
import { HitsterRoomScreen } from "./hitster-room-screen";

// The animation libraries need their native side; plain stand-ins do here.
jest.mock(
	"react-native-reanimated",
	() => require("../../../../test/reanimated-mock").reanimatedMock,
);
jest.mock(
	"react-native-worklets",
	() => require("../../../../test/reanimated-mock").workletsMock,
);

const common = messages.en.common;
const party = messages.en.party;
const stage = messages.en.games.hitster.stage;

// The clock call answers the server's time, here this test's own.
const mockMutate = jest.fn((...args: unknown[]) =>
	Promise.resolve(args[0] === "reactions:clock" ? Date.now() : null),
);
jest.mock("convex/react", () => ({
	...jest.requireActual("convex/react"),
	useConvexAuth: () => ({ isLoading: false, isAuthenticated: false }),
	useConvexConnectionState: jest.fn(() => ({ isWebSocketConnected: true })),
	useMutation: (reference: never) => (args: unknown) =>
		mockMutate(
			jest.requireActual("convex/server").getFunctionName(reference),
			args,
		),
}));
// Header buttons live in the native header, so the test draws them itself.
jest.mock("expo-router", () => ({
	...jest.requireActual("expo-router"),
	Stack: {
		Screen: ({ options }: { options: { headerRight?: () => unknown } }) =>
			options.headerRight?.() ?? null,
	},
	useRouter: () => ({ replace: jest.fn() }),
}));

type Row = {
	_id: string;
	displayName: string;
	role: string;
	lastSeen: number;
	kickedAt?: number;
	avatar?: string;
	hue?: string;
};

const row = (_id: string, extra: Partial<Row> = {}): Row => ({
	_id,
	displayName: _id,
	avatar: _id === "Bob" ? "fox" : "cat",
	hue: "green",
	role: _id === "Ann" ? "host" : "player",
	lastSeen: Date.now(),
	...extra,
});

function openRoom(options: Parameters<typeof serveRoom>[0]) {
	serveRoom(options);
	return renderScreen(<HitsterRoomScreen sessionId="session-1" />);
}

/** Serves the room's queries as `viewer` would see them. */
function serveRoom({
	viewer,
	host = "Ann",
	phase = "lobby",
	participants = [row("Ann"), row("Bob")],
	state = {},
}: {
	viewer: string;
	host?: string;
	phase?: string;
	participants?: Row[];
	state?: Record<string, unknown>;
}) {
	const bundle = {
		session: {
			_id: "session-1",
			title: "Friday songs",
			joinCode: "ABCDEF",
			hostParticipantId: host,
			status: phase === "lobby" ? "lobby" : "active",
		},
		participants,
		state: {
			mode: "original",
			packId: "pack",
			phase,
			targetCards: 10,
			turnOrder: participants.map((player) => player._id),
			activeIndex: 0,
			roundNumber: 1,
			timelines: [],
			tokens: [],
			stealClaims: [],
			deckRemaining: 5,
			...state,
		},
		hostPlayback: null,
	};
	const kicked = participants.some((p) => p._id === viewer && p.kickedAt);
	jest.mocked(useQuery).mockImplementation(((reference: never) => {
		const name = getFunctionName(reference);
		if (name === "sessions:ownSeat") return kicked ? null : viewer;
		if (name === "reactions:recent") return [];
		return bundle;
	}) as never);
	rememberSeat({
		sessionId: "session-1" as never,
		participantId: viewer as never,
		gameType: "hitster",
	});
}

/** Discs are hidden from the screen reader; the name beside them is read. */
const HIDDEN = { includeHiddenElements: true };

const avatarRender = jest.spyOn(avatars, "Avatar");
function expectRoomHeader(name = "Bob") {
	expect(avatarRender.mock.calls.map(([props]) => props)).toContainEqual(
		expect.objectContaining({
			name,
			avatar: name === "Bob" ? "fox" : "cat",
			hue: "green",
			testID: "room-avatar",
		}),
	);
	avatarRender.mockClear();
	expect(screen.getByTestId("header-hitster")).toBeTruthy();
	expect(
		screen.getByTestId("art-hitster", { includeHiddenElements: true }),
	).toBeTruthy();
	expect(
		screen.getByTestId("room-avatar", { includeHiddenElements: true }),
	).toBeTruthy();
}
beforeEach(() => {
	mockMutate.mockClear();
	avatarRender.mockClear();
});

describe("HitsterRoomScreen", () => {
	it("gives the host the room controls", async () => {
		const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
		await openRoom({ viewer: "Ann" });
		await fireEvent.press(screen.getByTestId("hitster-menu"));

		await fireEvent(screen.getByTestId("room-lock"), "valueChange", true);
		expect(mockMutate).toHaveBeenCalledWith(
			"sessions:setLocked",
			expect.objectContaining({ hostParticipantId: "Ann", locked: true }),
		);

		await fireEvent.changeText(screen.getByTestId("room-name"), " New name ");
		await fireEvent.press(screen.getByTestId("room-rename"));
		expect(mockMutate).toHaveBeenCalledWith(
			"sessions:rename",
			expect.objectContaining({ title: "New name" }),
		);

		await fireEvent.press(screen.getByTestId("room-remove-Bob"));
		const buttons = alert.mock.lastCall?.[2];
		await act(async () => buttons?.[1]?.onPress?.());
		expect(mockMutate).toHaveBeenCalledWith(
			"sessions:kickParticipant",
			expect.objectContaining({ targetParticipantId: "Bob" }),
		);

		await fireEvent.press(screen.getByTestId("room-make-host-Bob"));
		await act(async () => alert.mock.lastCall?.[2]?.[1]?.onPress?.());
		expect(mockMutate).toHaveBeenCalledWith(
			"sessions:transferHost",
			expect.objectContaining({ targetParticipantId: "Bob" }),
		);
	});

	it("lists the lobby's players on their discs and offers Show on TV", async () => {
		const guest = await openRoom({ viewer: "Bob" });
		expectRoomHeader();
		expect(screen.getByTestId("room-identity")).toHaveTextContent(/Bob/);
		await fireEvent.press(screen.getByTestId("room-identity"));
		expect(screen.getByTestId("avatar-picker-cancel")).toBeTruthy();
		await guest.unmount();
		await openRoom({ viewer: "Ann" });
		expectRoomHeader("Ann");
		expect(screen.getAllByTestId(/^player-avatar-/, HIDDEN)).toHaveLength(2);
		expect(screen.getByText(`Ann · ${common.session.host}`)).toBeTruthy();
		expect(screen.getByLabelText(party.showOnTv.buttonLabel)).toBeTruthy();
		expect(screen.getByTestId("show-on-tv-line")).toHaveTextContent(
			"Go to arcade-club.appelent.nl/tv and enter ABC DEF",
		);
		// Reactions start with the game.
		expect(screen.queryByTestId("reaction-tray")).toBeNull();
	});

	it("keeps the DJ's tray off while the song plays, and lets players react", async () => {
		const view = await openRoom({ viewer: "Ann", phase: "nowPlaying" });
		expect(screen.getByText(party.reactions.secret)).toBeTruthy();
		for (const key of screen.getAllByLabelText(/^React with/))
			expect(key).toBeDisabled();
		await view.unmount();

		await openRoom({ viewer: "Bob", phase: "nowPlaying" });
		expect(screen.queryByText(party.reactions.secret)).toBeNull();
		await fireEvent.press(screen.getByLabelText("React with 🔥"));
		expect(mockMutate).toHaveBeenCalledWith(
			"reactions:send",
			expect.objectContaining({ participantId: "Bob", emoji: "🔥" }),
		);
	});

	it("lets the DJ react once the song is revealed", async () => {
		await openRoom({ viewer: "Ann", phase: "reveal" });
		expect(screen.getByTestId("reaction-tray")).toBeTruthy();
		expect(screen.queryByText(party.reactions.secret)).toBeNull();
	});

	it("gives another player no room menu", async () => {
		await openRoom({ viewer: "Bob" });
		expect(screen.queryByTestId("hitster-menu")).toBeNull();
	});

	it("tells a removed player so and drops their seat", async () => {
		await openRoom({
			viewer: "Bob",
			participants: [row("Ann"), row("Bob", { kickedAt: 1 })],
		});
		expect(screen.getByText(common.session.removedTitle)).toBeTruthy();
		expect(findSeat("session-1")).toBeUndefined();
		expect(mockMutate).not.toHaveBeenCalledWith(
			"sessions:heartbeat",
			expect.anything(),
		);
	});

	it("leaves a removed player out of the standings and says why they won nothing", async () => {
		const recap = messages.en.games.hitster.bits.recap;
		await openRoom({
			viewer: "Ann",
			phase: "reveal",
			participants: [row("Ann"), row("Bob", { kickedAt: 1 })],
			state: {
				activeIndex: 1,
				timelines: [
					{ participantId: "Ann", cardIds: ["a"] },
					{ participantId: "Bob", cardIds: ["b"] },
				],
				lastRecap: {
					roundNumber: 1,
					cardId: "c",
					activeParticipantId: "Bob",
					activeRemoved: true,
					placementCorrect: false,
					tokenChanges: [],
					stealResults: [],
				},
			},
		});
		expect(
			screen.getByText(recap.activeRemovedLine.replace("{name}", "Bob")),
		).toBeTruthy();
		expect(screen.getByText(recap.nobodyWins)).toBeTruthy();
		expect(screen.queryByText(/placement/)).toBeNull();
		expect(screen.queryByText("Bob")).toBeNull();
		expect(screen.getByText("Ann")).toBeTruthy();
	});

	it("offers Play again to the host only", async () => {
		const view = await openRoom({ viewer: "Ann", phase: "finished" });
		expect(screen.getByTestId("results-winners")).toBeTruthy();
		expect(screen.getByText(common.endScreen.shareResult)).toBeTruthy();
		await fireEvent.press(screen.getByTestId("hitster-play-again"));
		expect(mockMutate).toHaveBeenCalledWith(
			"hitster:playAgain",
			expect.objectContaining({ participantId: "Ann" }),
		);
		await view.unmount();

		await openRoom({ viewer: "Bob", phase: "finished" });
		expect(screen.queryByTestId("hitster-play-again")).toBeNull();
		expect(screen.getByText(stage.waitingForPlayAgain)).toBeTruthy();
	});

	it("sends a heartbeat and marks a silent player as away", async () => {
		await openRoom({
			viewer: "Ann",
			phase: "reveal",
			participants: [
				row("Ann"),
				row("Bob", { lastSeen: Date.now() - SEAT_SILENT_AFTER_MS - 1 }),
			],
		});
		expect(mockMutate).toHaveBeenCalledWith(
			"sessions:heartbeat",
			expect.objectContaining({ participantId: "Ann" }),
		);
		expect(screen.getByTestId("room-away")).toHaveTextContent("Away: Bob");
	});

	it("says Reconnecting only once the connection has been down a moment", async () => {
		jest.useFakeTimers();
		jest
			.mocked(useConvexConnectionState)
			.mockReturnValue({ isWebSocketConnected: false } as never);
		await openRoom({ viewer: "Ann" });
		expect(screen.queryByTestId("reconnecting")).toBeNull();
		await act(async () => jest.advanceTimersByTime(1_500));
		expect(screen.getByTestId("reconnecting")).toBeTruthy();
		jest.useRealTimers();
	});

	describe("draws each stage", () => {
		const pack = listHitsterPacks()[0];
		const [first, second, third] = pack.cards;
		const players = [row("Ann"), row("Bob"), row("Cy")];
		const timelines = [
			{ participantId: "Ann", cardIds: [first.id] },
			{ participantId: "Bob", cardIds: [second.id] },
			{ participantId: "Cy", cardIds: [] },
		];
		const recap = messages.en.games.hitster.bits.recap;
		const board = messages.en.games.hitster.bits.scoreboard;

		it("lobby: the host can start once enough players are in", async () => {
			await openRoom({ viewer: "Ann", participants: players });
			expect(screen.getAllByTestId(/^player-avatar-/, HIDDEN)).toHaveLength(3);
			expect(screen.queryByTestId("hitster-timeline")).toBeNull();
			expect(screen.queryByTestId("reaction-tray")).toBeNull();
			// A signed-out host can keep the room by signing in, or close it.
			expect(screen.getAllByTestId("lobby-sign-in").length).toBeGreaterThan(0);
			expect(screen.getAllByTestId("lobby-close").length).toBeGreaterThan(0);
		});

		it("drags the mystery song to the last gap without a tap first", async () => {
			const responder = jest.spyOn(PanResponder, "create");
			try {
				await openRoom({
					viewer: "Bob",
					phase: "nowPlaying",
					participants: players,
					state: { packId: pack.id, activeIndex: 1, timelines },
				});
				for (const [id, y] of [
					["mystery-drag", 0],
					["gap-0", 50],
					["gap-1", 180],
				] as const) {
					await fireEvent(screen.getByTestId(id), "layout", {
						nativeEvent: { layout: { y, height: 44 } },
					});
				}
				const handlers = responder.mock.calls.find(
					([config]) =>
						config.onPanResponderRelease && config.onPanResponderMove,
				)?.[0];
				const gesture = { dy: 178 } as PanResponderGestureState;
				await act(async () => {
					handlers?.onPanResponderMove?.({} as never, gesture);
					handlers?.onPanResponderRelease?.({} as never, gesture);
				});
				expect(screen.getByTestId("hitster-slot-1")).toBeSelected();
			} finally {
				responder.mockRestore();
			}
		});

		it("turn: the player up places the song on their timeline, the others listen", async () => {
			const turn = {
				phase: "nowPlaying",
				participants: players,
				state: { packId: pack.id, activeIndex: 1, timelines },
			};
			const view = await openRoom({ viewer: "Bob", ...turn });
			expectRoomHeader();
			expect(screen.getByText(stage.yourTurnHeading)).toBeTruthy();
			expect(screen.getByTestId("hitster-lock")).toBeTruthy();
			expect(screen.getByTestId("mystery-drag")).toBeTruthy();
			await fireEvent.press(screen.getByTestId("hitster-slot-0"));
			expect(screen.getByTestId("hitster-slot-0")).toBeSelected();
			// Their timeline, to place the song in.
			expect(screen.getByTestId("hitster-placement")).toHaveTextContent(
				new RegExp(second.title),
			);
			expect(screen.getByTestId("reaction-tray")).toBeTruthy();
			await view.unmount();

			await openRoom({ viewer: "Cy", ...turn });
			expect(screen.getByTestId("active-timeline")).toHaveTextContent(
				new RegExp(second.title),
			);
			expect(screen.queryByText(stage.yourTurnHeading)).toBeNull();
			expect(
				screen.getByText(
					stage.activePlacingSongListen.replace("{name}", "Bob"),
				),
			).toBeTruthy();
		});

		it("shares the gap being considered, and spectators follow it until lock-in", async () => {
			const turn = {
				phase: "nowPlaying",
				participants: players,
				state: {
					packId: pack.id,
					activeIndex: 1,
					roundStartedAt: 300,
					timelines,
				},
			};
			const view = await openRoom({ viewer: "Bob", ...turn });
			mockMutate.mockClear();
			await fireEvent.press(screen.getByTestId("hitster-slot-1"));
			expect(mockMutate).toHaveBeenCalledWith(
				"hitster:previewGap",
				expect.objectContaining({
					participantId: "Bob",
					turnStartedAt: 300,
					dropIndex: 1,
				}),
			);
			// A preview is no guess.
			expect(mockMutate).not.toHaveBeenCalledWith(
				"hitster:submitGuess",
				expect.anything(),
			);
			await view.unmount();

			const watching = await openRoom({
				viewer: "Cy",
				...turn,
				state: {
					...turn.state,
					previewGap: {
						participantId: "Bob",
						turnStartedAt: 300,
						dropIndex: 1,
					},
				},
			});
			const timeline = messages.en.games.hitster.bits.timeline;
			expect(screen.getByTestId("watched-gap")).toHaveTextContent(
				timeline.lookingHere.replace("{name}", "Bob"),
			);
			await watching.unmount();

			await openRoom({
				viewer: "Cy",
				...turn,
				state: {
					...turn.state,
					// A stale preview from an earlier turn shows nothing.
					previewGap: {
						participantId: "Bob",
						turnStartedAt: 200,
						dropIndex: 1,
					},
				},
			});
			expect(screen.queryByTestId("watched-gap")).toBeNull();
		});

		it("never previews a steal, and the watched timeline returns once it is in", async () => {
			const turn = {
				phase: "nowPlaying",
				participants: players,
				state: {
					packId: pack.id,
					activeIndex: 1,
					roundStartedAt: 300,
					timelines,
					previewGap: {
						participantId: "Bob",
						turnStartedAt: 300,
						dropIndex: 1,
					},
				},
			};
			const view = await openRoom({
				viewer: "Cy",
				...turn,
				state: { ...turn.state, tokens: [{ participantId: "Cy", tokens: 1 }] },
			});
			mockMutate.mockClear();
			await fireEvent.press(screen.getByTestId("hitster-steal"));
			expect(screen.queryByTestId("active-timeline")).toBeNull();
			await fireEvent.press(screen.getByTestId("hitster-slot-0"));
			expect(mockMutate).not.toHaveBeenCalledWith(
				"hitster:previewGap",
				expect.anything(),
			);
			// The same screen, once the steal is in: the form is gone.
			serveRoom({
				viewer: "Cy",
				...turn,
				state: {
					...turn.state,
					stealClaims: [{ participantId: "Cy", submittedAt: 1 }],
				},
			});
			await view.rerender(<HitsterRoomScreen sessionId="session-1" />);
			expect(screen.getByTestId("watched-gap")).toBeTruthy();
		});

		it("shows spectators the locked-in gap in place of the preview", async () => {
			await openRoom({
				viewer: "Cy",
				phase: "nowPlaying",
				participants: players,
				state: {
					packId: pack.id,
					activeIndex: 1,
					timelines,
					pendingGuess: { participantId: "Bob", dropIndex: 0 },
				},
			});
			expect(screen.getByTestId("watched-gap")).toHaveTextContent(
				messages.en.games.hitster.bits.timeline.lockedHere.replace(
					"{name}",
					"Bob",
				),
			);
		});

		it("marks the submitted gap beside the corrected timeline", async () => {
			const older =
				pack.cards.find((c) => c.releaseYear < second.releaseYear) ??
				pack.cards.find((c) => c.releaseYear > second.releaseYear);
			if (!older) throw new Error("Need two distinct years");
			await openRoom({
				viewer: "Bob",
				phase: "reveal",
				participants: players,
				state: {
					packId: pack.id,
					timelines,
					pendingGuess: {
						participantId: "Bob",
						dropIndex: older.releaseYear < second.releaseYear ? 1 : 0,
					},
					lastRecap: {
						roundNumber: 1,
						cardId: older.id,
						activeParticipantId: "Bob",
						placementCorrect: false,
						stealResults: [],
					},
				},
			});
			expect(
				screen.getByText(messages.en.games.hitster.bits.timeline.selectedSpot),
			).toBeTruthy();
			expect(screen.getByTestId("hitster-revealed-card")).toHaveTextContent(
				new RegExp(older.title),
			);
		});
		it("does not award a correct spot when a required answer missed", async () => {
			await openRoom({
				viewer: "Bob",
				phase: "reveal",
				participants: players,
				state: {
					mode: "pro",
					packId: pack.id,
					timelines,
					lastRecap: {
						roundNumber: 1,
						cardId: third.id,
						activeParticipantId: "Bob",
						placementCorrect: true,
						artistCorrect: false,
						stealResults: [],
					},
				},
			});
			expect(
				screen.getByText(
					party.tv.hitster.answerMissed.replace("{name}", "Bob"),
				),
			).toBeTruthy();
		});
		it("VoiceOver: the gap being watched, the next stage and the recap wait in one queue", async () => {
			const queued = jest
				.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
				.mockImplementation(() => {});
			const plain = jest
				.spyOn(AccessibilityInfo, "announceForAccessibility")
				.mockImplementation(() => {});
			queued.mockClear();
			plain.mockClear();
			const turn = {
				viewer: "Cy",
				phase: "nowPlaying",
				participants: players,
				state: {
					packId: pack.id,
					activeIndex: 1,
					roundStartedAt: 300,
					timelines,
					previewGap: {
						participantId: "Bob",
						turnStartedAt: 300,
						dropIndex: 1,
					},
				},
			};
			const view = await openRoom(turn);
			const said = () => queued.mock.calls.map(([text]) => text as string);
			expect(said()).toHaveLength(1);
			expect(said()[0]).toContain(
				messages.en.games.hitster.bits.timeline.lookingHere.replace(
					"{name}",
					"Bob",
				),
			);

			serveRoom({
				...turn,
				phase: "reveal",
				state: {
					...turn.state,
					previewGap: undefined,
					timelines: [
						timelines[0],
						{ participantId: "Bob", cardIds: [second.id, third.id] },
						timelines[2],
					],
					lastRecap: {
						roundNumber: 1,
						cardId: third.id,
						activeParticipantId: "Bob",
						placementCorrect: true,
						cardWonByParticipantId: "Bob",
						tokenChanges: [],
						stealResults: [],
					},
				},
			});
			await view.rerender(<HitsterRoomScreen sessionId="session-1" />);
			const [, ...reveal] = said();
			expect(reveal).toHaveLength(2);
			expect(reveal).toContain(stage.statusRevealed.replace("{round}", "1"));
			const recapSpoken = reveal.find((text) => text.includes(third.title));
			expect(recapSpoken).toContain(recap.wonByName.replace("{name}", "Bob"));
			expect(plain).not.toHaveBeenCalled();
			for (const call of queued.mock.calls)
				expect(call[1]).toEqual({ queue: true });
			queued.mockRestore();
			plain.mockRestore();
		});

		it("reveal: the song, who won it and the standings", async () => {
			await openRoom({
				viewer: "Cy",
				phase: "reveal",
				participants: players,
				state: {
					packId: pack.id,
					activeIndex: 1,
					timelines: [
						timelines[0],
						{ participantId: "Bob", cardIds: [second.id, third.id] },
						timelines[2],
					],
					lastRecap: {
						roundNumber: 1,
						cardId: third.id,
						activeParticipantId: "Bob",
						placementCorrect: true,
						cardWonByParticipantId: "Bob",
						tokenChanges: [],
						stealResults: [],
					},
				},
			});
			expectRoomHeader();
			expect(screen.getByTestId("hitster-revealed-card")).toHaveTextContent(
				new RegExp(third.title),
			);
			expect(
				screen.getByText(recap.wonByName.replace("{name}", "Bob")),
			).toBeTruthy();
			expect(screen.getByText(stage.waitingForNextRound)).toBeTruthy();
			expect(
				screen.getByText(new RegExp(board.standingsHeading.split("{")[0], "i")),
			).toBeTruthy();
			expect(screen.getByTestId("reaction-tray")).toBeTruthy();
		});
	});
});
