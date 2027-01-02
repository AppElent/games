import {
	CLOCK_DEFAULTS,
	type ClockState,
	confirm,
	createClockState,
	endGame,
	go,
	pause,
	pickTeam,
	send,
	startGame,
	tick,
} from "@arcadeclub/core/beat-the-clock";
import { messages } from "@arcadeclub/core/messages";
import { mulberry32 } from "@arcadeclub/core/random";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { getFunctionName } from "convex/server";
import { AccessibilityInfo, Alert } from "react-native";
import { renderScreen } from "../../../../test/render-screen";
import { takeReturnTarget } from "../../../auth/return-target";
import { useQuery } from "../../../convex/query-cache";
import * as avatars from "../../profile/avatar/avatar";
import { rememberSeat } from "../../sessions/session-seats";
import { ClockRoomScreen } from "./clock-room-screen";

// The animation libraries need their native side; plain stand-ins do here.
jest.mock(
	"react-native-reanimated",
	() => require("../../../../test/reanimated-mock").reanimatedMock,
);
jest.mock(
	"react-native-worklets",
	() => require("../../../../test/reanimated-mock").workletsMock,
);

// The clock call answers the server's time, here this test's own.
const mockMutate = jest.fn((...args: unknown[]) =>
	Promise.resolve(args[0] === "reactions:clock" ? Date.now() : null),
);
jest.mock("convex/react", () => ({
	...jest.requireActual("convex/react"),
	useConvexAuth: () => ({ isLoading: false, isAuthenticated: false }),
	useConvexConnectionState: () => ({ isWebSocketConnected: true }),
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
	useRouter: () => mockRouter,
}));
const mockRouter = { replace: jest.fn(), push: jest.fn() };

const copy = messages.en.games.beatTheClock;
const reactions = messages.en.party.reactions;
const WORDS = ["apple", "bridge", "candle", "dolphin", "engine"];

/** Ann (host) and Bob on the first team, Cy and Dee on the second. */
const PLAYERS = ["Ann", "Bob", "Cy", "Dee"];
const participants = PLAYERS.map((id) => ({
	_id: id,
	displayName: id,
	avatar: id === "Ann" ? "bear" : "owl",
	hue: "pink",
	role: id === "Ann" ? "host" : "player",
	lastSeen: Date.now(),
}));

function lobby() {
	let state = createClockState({
		...CLOCK_DEFAULTS,
		packId: "pack",
		locale: "en",
	});
	for (const [index, id] of PLAYERS.entries())
		state = pickTeam(state, id, index < 2 ? 0 : 1);
	return state;
}

const ago = (ms: number) => Date.now() - ms;

/** A dealt turn, and who plays which part in it. */
function dealt() {
	const state = startGame(lobby(), PLAYERS, 100, mulberry32(1), ago(5_000));
	const describer = state.turn?.describerId as string;
	const team = state.turn?.team ?? 0;
	const mates = PLAYERS.filter(
		(id) => (PLAYERS.indexOf(id) < 2 ? 0 : 1) === team,
	);
	return {
		state,
		describer,
		teammate: mates.find((id) => id !== describer) as string,
		referee: PLAYERS.find((id) => !mates.includes(id)) as string,
	};
}

function describing() {
	const turn = dealt();
	const state = tick(
		go(turn.state, turn.describer, ago(4_000)),
		turn.describer,
		0,
		true,
	);
	return { ...turn, state };
}

/** Who may see the words now, as `beatTheClock.getBundle` decides. */
function wordsFor(state: ClockState, viewer: string, describer: string) {
	if (!state.turn || state.phase === "ready") return null;
	if (state.phase !== "describing" && state.phase !== "timeUp") return WORDS;
	if (state.paused) return null;
	const team = (id: string) => (PLAYERS.indexOf(id) < 2 ? 0 : 1);
	return viewer === describer || team(viewer) !== state.turn.team
		? WORDS
		: null;
}

/** Answers the room's queries with this state, as this viewer sees it. */
function serve(
	state: ClockState,
	viewer: string,
	describer = "",
	people = participants,
	{
		status = state.phase === "lobby" ? "lobby" : "active",
		ownSeat = viewer as string | null,
	} = {},
) {
	const { deck, used: _used, turn, ...shared } = state;
	const bundle = {
		session: {
			_id: "session-1",
			title: "Clock night",
			joinCode: "ABCDEF",
			hostParticipantId: "Ann",
			status,
		},
		participants: people,
		viewerId: viewer,
		state: {
			...shared,
			deckLeft: deck.length,
			packWillRunLow: false,
			turn: turn ? { ...turn, words: undefined } : undefined,
		},
		words: wordsFor(state, viewer, describer),
	};
	jest.mocked(useQuery).mockImplementation(((reference: never) => {
		const name = getFunctionName(reference);
		if (name === "sessions:ownSeat") return ownSeat;
		if (name === "reactions:recent") return [];
		return bundle;
	}) as never);
	rememberSeat({
		sessionId: "session-1" as never,
		participantId: viewer as never,
		gameType: "beat-the-clock",
	});
}

function openRoom(...args: Parameters<typeof serve>) {
	serve(...args);
	return renderScreen(<ClockRoomScreen sessionId="session-1" />);
}

/** Moves an open room on to a new state, as a fresh query answer would. */
async function moveOn(
	room: Awaited<ReturnType<typeof openRoom>>,
	...args: Parameters<typeof serve>
) {
	serve(...args);
	await room.rerender(<ClockRoomScreen sessionId="session-1" />);
}

const tray = () => screen.getAllByLabelText(/^React with/);
function expectTrayOff() {
	expect(screen.getByText(reactions.secret)).toBeTruthy();
	for (const key of tray()) expect(key).toBeDisabled();
}
function expectTrayOn() {
	expect(screen.queryByText(reactions.secret)).toBeNull();
	for (const key of tray()) expect(key).toBeEnabled();
}

const avatarRender = jest.spyOn(avatars, "Avatar");
function expectRoomHeader(name: string) {
	expect(avatarRender.mock.calls.map(([props]) => props)).toContainEqual(
		expect.objectContaining({
			name,
			avatar: name === "Ann" ? "bear" : "owl",
			hue: "pink",
			testID: "room-avatar",
		}),
	);
	avatarRender.mockClear();
	expect(screen.getByTestId("header-beat-the-clock")).toBeTruthy();
	expect(
		screen.getByTestId("art-beat-the-clock", { includeHiddenElements: true }),
	).toBeTruthy();
	expect(
		screen.getByTestId("room-avatar", { includeHiddenElements: true }),
	).toBeTruthy();
}
beforeEach(() => {
	mockMutate.mockClear();
	mockRouter.replace.mockClear();
	mockRouter.push.mockClear();
	avatarRender.mockClear();
});

describe("ClockRoomScreen", () => {
	it("opens the profile picker from a seated player's identity", async () => {
		await openRoom(lobby(), "Bob");
		await fireEvent.press(screen.getByTestId("room-identity"));
		expect(screen.getByTestId("avatar-picker-save")).toBeDisabled();
	});
	it("lobby: both teams, Start for the host, and no reactions yet", async () => {
		await openRoom(lobby(), "Ann");
		expectRoomHeader("Ann");
		expect(screen.getByTestId("clock-team-0")).toHaveTextContent(/Ann/);
		expect(screen.getByTestId("clock-team-1")).toHaveTextContent(/Cy/);
		expect(screen.getByTestId("clock-start")).toBeTruthy();
		expect(screen.getByTestId("clock-share")).toHaveTextContent(
			copy.lobby.share,
		);
		await fireEvent.press(screen.getByTestId("room-qr"));
		expect(
			screen.getAllByLabelText(messages.en.common.joinPanel.scanQrLabel),
		).toHaveLength(2);
		expect(screen.queryByTestId("reaction-tray")).toBeNull();
	});

	it("lobby: a host alone sees themselves as host, with no team controls yet", async () => {
		const alone = createClockState({
			...CLOCK_DEFAULTS,
			packId: "pack",
			locale: "en",
		});
		await openRoom(alone, "Ann", "", [participants[0]]);
		expect(screen.getByText(copy.lobby.emptyTitle)).toBeTruthy();
		expect(screen.getByText(copy.lobby.aloneHost)).toBeTruthy();
		expect(screen.queryByText(/No team yet/)).toBeNull();
		expect(screen.queryByTestId("clock-shuffle")).toBeNull();
	});

	it("lobby: a signed-out host can sign in and keep the room, or close it", async () => {
		await openRoom(lobby(), "Ann");
		await fireEvent.press(screen.getByTestId("lobby-sign-in"));
		expect(mockRouter.push).toHaveBeenCalledWith("/sign-in");
		// The rebuilt app comes back to this room once signed in.
		expect(takeReturnTarget("user-1")).toEqual({
			pathname: "/beat-the-clock/[sessionId]",
			params: { sessionId: "session-1" },
		});

		const alert = jest.spyOn(Alert, "alert");
		await fireEvent.press(screen.getByTestId("lobby-close"));
		const exit = messages.en.common.lobbyExit;
		expect(alert).toHaveBeenCalledWith(
			exit.closeTitle,
			exit.closeBody,
			expect.any(Array),
		);
		const buttons = alert.mock.calls[0]?.[2] ?? [];
		await act(async () => {
			await buttons.find((b) => b.text === exit.closeConfirm)?.onPress?.();
		});
		expect(mockMutate).toHaveBeenCalledWith(
			"sessions:cancel",
			expect.objectContaining({
				sessionId: "session-1",
				hostParticipantId: "Ann",
			}),
		);
		expect(mockRouter.replace).toHaveBeenCalledWith("/");
		alert.mockRestore();
	});

	it("lobby: a failed close keeps the room and says so", async () => {
		await openRoom(lobby(), "Ann");
		const plain = mockMutate.getMockImplementation();
		mockMutate.mockImplementation((...args: unknown[]) =>
			args[0] === "sessions:cancel"
				? Promise.reject(new Error("offline"))
				: (plain?.(...args) ?? Promise.resolve(null)),
		);
		const alert = jest.spyOn(Alert, "alert");
		await fireEvent.press(screen.getByTestId("lobby-close"));
		const exit = messages.en.common.lobbyExit;
		const buttons = alert.mock.calls[0]?.[2] ?? [];
		await act(async () => {
			await buttons.find((b) => b.text === exit.closeConfirm)?.onPress?.();
		});
		expect(
			screen.getByText(messages.en.common.errors.somethingWentWrong),
		).toBeTruthy();
		expect(mockRouter.replace).not.toHaveBeenCalled();
		expect(screen.getByTestId("lobby-close")).toBeTruthy();
		if (plain) mockMutate.mockImplementation(plain);
		alert.mockRestore();
	});

	it("lobby: while a close runs, no copy of the actions offers another try", async () => {
		let finish = () => {};
		const pending = new Promise<null>((resolve) => {
			finish = () => resolve(null);
		});
		const plain = mockMutate.getMockImplementation();
		mockMutate.mockImplementation((...args: unknown[]) =>
			args[0] === "sessions:cancel"
				? pending
				: (plain?.(...args) ?? Promise.resolve(null)),
		);
		await openRoom(lobby(), "Ann");
		await fireEvent.press(screen.getByTestId("clock-menu"));
		expect(screen.getAllByTestId("lobby-close")).toHaveLength(2);
		const alert = jest.spyOn(Alert, "alert");
		await fireEvent.press(screen.getAllByTestId("lobby-close")[1]);
		const exit = messages.en.common.lobbyExit;
		const buttons = alert.mock.calls[0]?.[2] ?? [];
		await act(async () => {
			buttons.find((b) => b.text === exit.closeConfirm)?.onPress?.();
		});
		for (const close of screen.getAllByTestId("lobby-close")) {
			expect(close).toBeDisabled();
			expect(close).toHaveTextContent(exit.closing);
		}
		for (const signIn of screen.getAllByTestId("lobby-sign-in"))
			expect(signIn).toBeDisabled();
		await act(async () => finish());
		expect(mockRouter.replace).toHaveBeenCalledWith("/");
		if (plain) mockMutate.mockImplementation(plain);
		alert.mockRestore();
	});

	it("lobby: a reopened room's lobby can't be closed", async () => {
		await openRoom(lobby(), "Ann", "", participants, { status: "active" });
		expect(screen.getByTestId("clock-start")).toBeTruthy();
		expect(screen.queryByTestId("lobby-close")).toBeNull();
		expect(screen.queryByTestId("lobby-sign-in")).toBeNull();
	});

	it("lobby: a seat that is no longer this phone's offers no way out", async () => {
		await openRoom(lobby(), "Ann", "", participants, { ownSeat: null });
		expect(screen.queryByTestId("lobby-close")).toBeNull();
	});

	it("turn: the describer readies up, then ticks the words with the tray off", async () => {
		const turn = dealt();
		const ready = await openRoom(turn.state, turn.describer, turn.describer);
		expect(screen.getByText(copy.describer.readyTitle)).toBeTruthy();
		expect(screen.getByTestId("clock-go")).toBeTruthy();
		await ready.unmount();
		// Only the live turn's queries count below, not the ready screen's.
		jest.mocked(useQuery).mockClear();

		const live = describing();
		await openRoom(live.state, live.describer, live.describer);
		expectRoomHeader(live.describer);
		for (const [index, word] of WORDS.entries())
			expect(screen.getByTestId(`clock-word-${index}`)).toHaveTextContent(
				new RegExp(word),
			);
		expect(screen.getByTestId("clock-word-0")).toBeChecked();
		// The tray steps aside so End turn early sits under the words (APP-2243),
		// while the room's reactions still arrive.
		expect(screen.queryByTestId("reaction-tray")).toBeNull();
		expect(
			jest
				.mocked(useQuery)
				.mock.calls.some(
					([reference, args]) =>
						getFunctionName(reference as never) === "reactions:recent" &&
						args !== "skip",
				),
		).toBe(true);
		expect(screen.getByTestId("clock-end-early")).toHaveTextContent(
			copy.describer.endEarly,
		);
		expect(
			screen.getByText(copy.guessedCount.replace("{n}", "1")),
		).toBeTruthy();
	});

	it("turn: the guessers react without the words; the referees hold them", async () => {
		const live = describing();
		const guesser = await openRoom(live.state, live.teammate, live.describer);
		for (const word of WORDS) expect(screen.queryByText(word)).toBeNull();
		expectTrayOn();
		await guesser.unmount();

		await openRoom(live.state, live.referee, live.describer);
		expect(screen.getByText(WORDS[0])).toBeTruthy();
		expectTrayOff();
	});

	it("pause: the describer's tray stays away, the words hidden", async () => {
		const live = describing();
		const paused = pause(live.state, ago(2_000));
		const describer = await openRoom(paused, live.describer, live.describer);
		expect(screen.getByText(copy.paused.title)).toBeTruthy();
		for (const word of WORDS) expect(screen.queryByText(word)).toBeNull();
		expect(screen.queryByTestId("reaction-tray")).toBeNull();
		await describer.unmount();

		const referee = await openRoom(paused, live.referee, live.describer);
		expectTrayOff();
		await referee.unmount();

		await openRoom(paused, live.teammate, live.describer);
		expectTrayOn();
	});

	it("check and score: everyone sees the words and reacts, the describer too", async () => {
		const live = describing();
		const checking = send(live.state, live.describer, ago(3_000));
		// The referees may flag a ticked word.
		const referee = await openRoom(checking, live.referee, live.describer);
		expect(screen.getByTestId("clock-flag-0")).toBeTruthy();
		expectTrayOn();
		await referee.unmount();

		const check = await openRoom(checking, live.describer, live.describer);
		expect(screen.getByText(WORDS[0])).toBeTruthy();
		expectTrayOn();
		await check.unmount();

		// Confirmed long enough ago that phones have moved on to the score.
		const scored = confirm(checking, live.referee, ago(2_500));
		await openRoom(scored, live.describer, live.describer);
		expectRoomHeader(live.describer);
		expect(screen.getByText(copy.score.gain.replace("{n}", "1"))).toBeTruthy();
		expectTrayOn();
	});

	it("ranks the second team first when it wins and shares first on a tie", async () => {
		const state = describing().state;
		const view = await openRoom(endGame({ ...state, scores: [24, 31] }), "Ann");
		expect(screen.getAllByTestId("clock-place")[0]).toHaveTextContent("1");
		expect(
			screen.getAllByText(/^(31|24)$/).map((node) => node.props.children),
		).toEqual([31, 24]);
		await view.unmount();
		await openRoom(endGame({ ...state, scores: [24, 24] }), "Ann");
		for (const rank of screen.getAllByTestId("clock-place"))
			expect(rank).toHaveTextContent("1");
	});
	it("finished: a player can share the result but only the host can restart", async () => {
		await openRoom(endGame(describing().state), "Bob");
		expect(screen.getByTestId("results-winners")).toBeTruthy();
		expect(
			screen.getByRole("button", {
				name: messages.en.common.endScreen.shareResult,
			}),
		).toBeTruthy();
		expect(screen.queryByTestId("clock-play-again")).toBeNull();
	});
	it("finished: the winner screen, with Play again for the host", async () => {
		const live = describing();
		const over = endGame(live.state);
		await openRoom(over, "Ann");
		expect(screen.getByTestId("clock-play-again")).toBeTruthy();
		expectTrayOn();
	});

	describe("VoiceOver", () => {
		let announce: jest.SpyInstance;
		beforeEach(() => {
			announce = jest
				.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
				.mockImplementation(() => {});
		});
		afterEach(() => announce.mockRestore());
		const spoken = () => announce.mock.calls.map(([text]) => text);

		it("lobby: reads the status line once when it changes, not on open", async () => {
			let unpicked = createClockState({
				...CLOCK_DEFAULTS,
				packId: "pack",
				locale: "en",
			});
			for (const [index, id] of PLAYERS.entries())
				if (id !== "Bob") unpicked = pickTeam(unpicked, id, index < 2 ? 0 : 1);
			const room = await openRoom(unpicked, "Bob");
			expect(spoken()).toEqual([]);
			await moveOn(room, lobby(), "Bob");
			await moveOn(room, lobby(), "Bob");
			expect(spoken()).toEqual([
				copy.lobby.statusWaiting.replace("{host}", "Ann"),
			]);
			expect(announce).toHaveBeenCalledWith(expect.any(String), {
				queue: true,
			});
		});

		it("check: the verdict once, then the next turn as a new stage", async () => {
			const live = describing();
			const checking = send(live.state, live.describer, ago(3_000));
			const room = await openRoom(checking, live.referee, live.describer);
			expect(spoken()).toEqual([]);

			const confirmed = confirm(checking, live.referee, Date.now());
			await moveOn(room, confirmed, live.referee, live.describer);
			await moveOn(room, confirmed, live.referee, live.describer);
			expect(spoken()).toHaveLength(1);
			expect(spoken()[0]).toContain(live.referee);
		});

		it("turn: the header's new turn is read out when the check opens", async () => {
			const live = describing();
			const room = await openRoom(live.state, live.referee, live.describer);
			expect(spoken()).toEqual([]);
			const checking = send(live.state, live.describer, Date.now());
			await moveOn(room, checking, live.referee, live.describer);
			expect(spoken()).toEqual([
				copy.meta.check.replace("{turn}", String(checking.turnNumber)),
			]);
		});
	});
});
