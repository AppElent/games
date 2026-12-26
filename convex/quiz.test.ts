import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
	advance,
	arrange,
	deletedSessionId,
	expectCode,
	fields,
	freezeClock,
	getDoc,
	guestIdOf,
	HOST_USER,
	HOSTED,
	hostSession,
	impostor,
	impostors,
	joinWithCode,
	outsider,
	type ParticipantId,
	type SessionId,
	sessionCount,
	setup,
	signedInHost,
	type T,
	T0,
} from "./test.helpers";

freezeClock();

const QUESTIONS = [
	{
		id: "q1",
		prompt: "One?",
		choices: [
			{ id: "a", label: "A" },
			{ id: "b", label: "B" },
		],
		correctChoiceIds: ["a"],
		durationSeconds: 20,
		points: 1000,
	},
	{
		id: "q2",
		prompt: "Two?",
		choices: [
			{ id: "a", label: "A" },
			{ id: "b", label: "B" },
		],
		correctChoiceIds: ["a", "b"],
		durationSeconds: 10,
		points: 500,
	},
];

function owner(t: T, subject = "user_owner") {
	return t.withIdentity({ subject });
}

function createSet(t: T, subject?: string) {
	return owner(t, subject).mutation(api.quiz.createSet, {
		title: "Set",
		description: "About",
		questions: QUESTIONS,
	});
}

/** The client flow: one `create`. */
async function newQuiz(t: T) {
	const quizSetId = await createSet(t);
	const host = signedInHost(t);
	const { sessionId, participantId, joinCode } = await host.mutation(
		api.quiz.create,
		{ ...HOSTED, quizSetId },
	);
	const stored = await t.query(api.quiz.getBundle, { sessionId });
	return {
		host,
		sessionId,
		hostId: participantId,
		joinCode: joinCode as string,
		quizSetId,
		stateId: stored?.quizState?._id as Id<"liveQuizStates">,
	};
}

async function quizWithPlayer(t: T) {
	const quiz = await newQuiz(t);
	const joined = await joinWithCode(t, quiz.joinCode, guestIdOf("player"));
	return { ...quiz, player: joined.participantId };
}

/** The host's client moving the quiz on. */
async function advancePhase(t: T, sessionId: SessionId) {
	const session = await getDoc(t, sessionId);
	const participantId = session?.hostParticipantId as ParticipantId;
	return await t.mutation(api.quiz.advancePhase, { sessionId, participantId });
}

function answer(
	t: T,
	sessionId: SessionId,
	participantId: ParticipantId,
	selectedChoiceIds: string[],
) {
	return t.mutation(api.quiz.submitAnswer, {
		sessionId,
		participantId,
		selectedChoiceIds,
	});
}

async function bundle(t: T, sessionId: SessionId) {
	const result = await t.query(api.quiz.getBundle, { sessionId });
	if (!result) {
		throw new Error("Expected a quiz bundle");
	}
	return result;
}

describe("quiz sets", () => {
	it("creates the sample set once and lists it publicly", async () => {
		const t = setup();
		const first = await t.mutation(api.quiz.ensureSampleSet, {});
		await expect(t.mutation(api.quiz.ensureSampleSet, {})).resolves.toBe(first);
		const samples = await t.query(api.quiz.listSampleSets, {});
		expect(samples.map((set) => set._id)).toEqual([first]);
		expect(samples[0].title).toBe("Starter Quiz");
		expect(samples[0].isSample).toBe(true);
		expect(samples[0].ownerUserId).toBeUndefined();
		expect(samples[0].questions.map((question) => question.id)).toEqual([
			"q1",
			"q2",
			"q3",
		]);
		await expect(
			t.query(api.quiz.getSet, { quizSetId: first }),
		).resolves.toMatchObject({ _id: first });
	});

	it("stores an owned set privately", async () => {
		const t = setup();
		const quizSetId = await createSet(t);
		expect(
			fields(await owner(t).query(api.quiz.getSet, { quizSetId })),
		).toEqual({
			ownerUserId: "user_owner",
			title: "Set",
			description: "About",
			questions: QUESTIONS,
			isSample: false,
		});
		await expect(t.query(api.quiz.getSet, { quizSetId })).resolves.toBeNull();
		await expect(
			owner(t, "user_other").query(api.quiz.getSet, { quizSetId }),
		).resolves.toBeNull();
		expect(
			(await owner(t).query(api.quiz.listMine, {})).map((set) => set._id),
		).toEqual([quizSetId]);
		await expect(
			owner(t, "user_other").query(api.quiz.listMine, {}),
		).resolves.toEqual([]);
	});

	it("is null for a deleted set", async () => {
		const t = setup();
		const quizSetId = await createSet(t);
		await owner(t).mutation(api.quiz.deleteSet, { quizSetId });
		await expect(
			owner(t).query(api.quiz.getSet, { quizSetId }),
		).resolves.toBeNull();
	});

	it("updates a set for its owner", async () => {
		const t = setup();
		const quizSetId = await createSet(t);
		await owner(t).mutation(api.quiz.updateSet, {
			quizSetId,
			title: "Renamed",
			questions: QUESTIONS.slice(0, 1),
		});
		const stored = await owner(t).query(api.quiz.getSet, { quizSetId });
		expect(stored?.title).toBe("Renamed");
		expect(stored?.description).toBeUndefined();
		expect(stored?.questions).toHaveLength(1);
	});

	it("answers signInRequired to a guest", async () => {
		const t = setup();
		const quizSetId = await createSet(t);
		await expectCode(
			t.mutation(api.quiz.createSet, { title: "x", questions: [] }),
			"signInRequired",
		);
		await expectCode(
			t.mutation(api.quiz.updateSet, { quizSetId, title: "x", questions: [] }),
			"signInRequired",
		);
		await expectCode(
			t.mutation(api.quiz.deleteSet, { quizSetId }),
			"signInRequired",
		);
		await expectCode(t.query(api.quiz.listMine, {}), "signInRequired");
	});

	it("answers quizSetNotFound to anyone but the owner, even for a sample", async () => {
		const t = setup();
		const quizSetId = await createSet(t);
		const sample = await t.mutation(api.quiz.ensureSampleSet, {});
		const other = owner(t, "user_other");
		for (const id of [quizSetId, sample]) {
			await expectCode(
				other.mutation(api.quiz.updateSet, {
					quizSetId: id,
					title: "x",
					questions: [],
				}),
				"quizSetNotFound",
			);
			await expectCode(
				other.mutation(api.quiz.deleteSet, { quizSetId: id }),
				"quizSetNotFound",
			);
		}
	});
});

describe("new quiz", () => {
	it("prepares a lobby state and leaves the session in the lobby", async () => {
		const t = setup();
		const { sessionId, quizSetId, stateId } = await newQuiz(t);
		const { quizState, quizSet, session, answers } = await bundle(t, sessionId);
		expect(quizState?._id).toBe(stateId);
		expect(fields(quizState)).toEqual({
			sessionId,
			quizSetId,
			phase: "lobby",
			currentQuestionIndex: 0,
			showCorrectAnswer: false,
		});
		expect(quizSet?._id).toBe(quizSetId);
		expect(session.status).toBe("lobby");
		expect(session.authPolicy).toBe("hostChoice");
		expect(answers).toEqual([]);
	});
});

describe("joining", () => {
	it("adds a code joiner as a player and a spectator as a watcher", async () => {
		const t = setup();
		const { sessionId, joinCode } = await newQuiz(t);
		const player = await joinWithCode(t, joinCode, guestIdOf("two"));
		expect(player).toEqual({
			sessionId,
			participantId: player.participantId,
			gameType: "live-quiz",
			seatClaimed: false,
		});
		await joinWithCode(t, joinCode, guestIdOf("watch"), { asSpectator: true });
		const { participants } = await bundle(t, sessionId);
		expect(participants.map((row) => row.role)).toEqual([
			"host",
			"player",
			"watcher",
		]);
	});
});

describe("advancePhase", () => {
	it("walks every phase, question by question, to the finish", async () => {
		const t = setup();
		const { sessionId } = await newQuiz(t);
		advance(1000);
		await expect(advancePhase(t, sessionId)).resolves.toBe("question");
		let { quizState, session } = await bundle(t, sessionId);
		expect(quizState?.questionStartedAt).toBe(T0 + 1000);
		expect(quizState?.showCorrectAnswer).toBe(false);
		expect(session.status).toBe("active");
		expect(session.startedAt).toBe(T0 + 1000);

		await expect(advancePhase(t, sessionId)).resolves.toBe("reveal");
		({ quizState } = await bundle(t, sessionId));
		expect(quizState?.phase).toBe("reveal");
		expect(quizState?.showCorrectAnswer).toBe(true);

		await expect(advancePhase(t, sessionId)).resolves.toBe("scoreboard");
		({ quizState } = await bundle(t, sessionId));
		expect(quizState?.phase).toBe("scoreboard");

		advance(1000);
		await expect(advancePhase(t, sessionId)).resolves.toBe("question");
		({ quizState } = await bundle(t, sessionId));
		expect(quizState?.phase).toBe("question");
		expect(quizState?.currentQuestionIndex).toBe(1);
		expect(quizState?.questionStartedAt).toBe(T0 + 2000);
		expect(quizState?.showCorrectAnswer).toBe(false);

		await advancePhase(t, sessionId);
		await advancePhase(t, sessionId);
		advance(1000);
		await expect(advancePhase(t, sessionId)).resolves.toBe("finished");
		({ quizState, session } = await bundle(t, sessionId));
		expect(quizState?.phase).toBe("finished");
		expect(quizState?.questionStartedAt).toBeUndefined();
		expect(quizState?.showCorrectAnswer).toBe(true);
		expect(session.status).toBe("completed");
		expect(session.completedReason).toBe("finished");
		expect(session.endedAt).toBe(T0 + 3000);
		expect(session.startedAt).toBe(T0 + 1000);
		expect(session.participantCount).toBe(1);
		expect(session.winnerParticipantIds).toEqual([]);

		await expect(advancePhase(t, sessionId)).resolves.toBe("finished");
	});

	it("answers hostOnly to anyone but the host, even naming the host's id", async () => {
		const t = setup();
		const { sessionId, hostId, player } = await quizWithPlayer(t);
		const asHost = { sessionId, participantId: hostId };
		await expectCode(
			impostor(t).mutation(api.quiz.advancePhase, asHost),
			"hostOnly",
		);
		await expectCode(
			owner(t, "user_stranger").mutation(api.quiz.advancePhase, asHost),
			"hostOnly",
		);
		await expectCode(
			t.mutation(api.quiz.advancePhase, { sessionId, participantId: player }),
			"hostOnly",
		);
		const { quizState } = await bundle(t, sessionId);
		expect(quizState?.phase).toBe("lobby");
	});

	it("names every top scorer a winner", async () => {
		const t = setup();
		const { sessionId, joinCode, player, stateId } = await quizWithPlayer(t);
		const tied = await joinWithCode(t, joinCode, guestIdOf("tied"));
		const loser = await joinWithCode(t, joinCode, guestIdOf("loser"));
		await advancePhase(t, sessionId);
		await answer(t, sessionId, player, ["a"]);
		await answer(t, sessionId, tied.participantId, ["a"]);
		await answer(t, sessionId, loser.participantId, ["b"]);
		await arrange(t, stateId, {
			phase: "scoreboard",
			currentQuestionIndex: 1,
		});
		await expect(advancePhase(t, sessionId)).resolves.toBe("finished");
		const { session } = await bundle(t, sessionId);
		expect(session.winnerParticipantIds).toEqual([player, tied.participantId]);
		expect(session.participantCount).toBe(4);
	});

	it("names no winner the host removed during the quiz", async () => {
		const t = setup();
		const { host, sessionId, hostId, joinCode, player, stateId } =
			await quizWithPlayer(t);
		const second = await joinWithCode(t, joinCode, guestIdOf("second"));
		await advancePhase(t, sessionId);
		await answer(t, sessionId, player, ["a"]);
		await answer(t, sessionId, second.participantId, ["a"]);
		await host.mutation(api.sessions.kickParticipant, {
			sessionId,
			hostParticipantId: hostId,
			targetParticipantId: player,
		});
		await arrange(t, stateId, {
			phase: "scoreboard",
			currentQuestionIndex: 1,
		});
		await expect(advancePhase(t, sessionId)).resolves.toBe("finished");
		const { session } = await bundle(t, sessionId);
		expect(session.winnerParticipantIds).toEqual([second.participantId]);
		const { answers, quizState } = await bundle(t, sessionId);
		// Off every screen: the host's end screen and scoreboard too.
		expect(answers.map((entry) => entry.participantId)).toEqual([
			second.participantId,
		]);
		expect(quizState?.players).toEqual([second.participantId]);
		expect(quizState?.standings).toEqual([
			{ participantId: second.participantId, score: answers[0].score },
		]);
		// A second removal after the end keeps the first time, so the result stands.
		const kickedAt = (await getDoc(t, player))?.kickedAt;
		advance(60_000);
		await host.mutation(api.sessions.kickParticipant, {
			sessionId,
			hostParticipantId: hostId,
			targetParticipantId: player,
		});
		expect((await getDoc(t, player))?.kickedAt).toBe(kickedAt);
		const results = await t.query(api.profile.results, { sessionId });
		expect(results?.map((entry) => entry.participantId)).toEqual([
			second.participantId,
		]);
		const ended = await bundle(t, sessionId);
		expect(ended.players).toEqual([second.participantId]);
		expect(ended.winners).toEqual([second.participantId]);
	});

	it("names an older quiz's players and winners without the removed one", async () => {
		const t = setup();
		const { host, sessionId, hostId, joinCode, player, stateId } =
			await quizWithPlayer(t);
		const second = await joinWithCode(t, joinCode, guestIdOf("second"));
		await advancePhase(t, sessionId);
		await answer(t, sessionId, player, ["a"]);
		advance(5000);
		await answer(t, sessionId, second.participantId, ["a"]);
		await host.mutation(api.sessions.kickParticipant, {
			sessionId,
			hostParticipantId: hostId,
			targetParticipantId: player,
		});
		await arrange(t, stateId, {
			phase: "scoreboard",
			currentQuestionIndex: 1,
		});
		await advancePhase(t, sessionId);
		// Stored before quizzes kept their players: the removed top scorer won.
		await t.run(async (ctx) => {
			await ctx.db.patch(stateId, { players: undefined });
			await ctx.db.patch(sessionId, { winnerParticipantIds: [player] });
		});
		// Read without its answers: who held a player's seat, and no winner
		// rather than the removed one.
		const ended = await bundle(t, sessionId);
		expect(ended.players).toEqual([second.participantId]);
		expect(ended.winners).toEqual([]);
		const results = await t.query(api.profile.results, { sessionId });
		expect(
			results?.map(({ participantId, won }) => ({ participantId, won })),
		).toEqual([{ participantId: second.participantId, won: false }]);
	});

	it("answers quizNotPrepared without a state", async () => {
		const t = setup();
		const { sessionId } = await hostSession(t, "live-quiz", "room");
		await expectCode(advancePhase(t, sessionId), "quizNotPrepared");
	});

	it("answers quizSetNotFound once the set is gone", async () => {
		const t = setup();
		const { sessionId, quizSetId } = await newQuiz(t);
		await owner(t).mutation(api.quiz.deleteSet, { quizSetId });
		await expectCode(advancePhase(t, sessionId), "quizSetNotFound");
	});
});

describe("submitAnswer", () => {
	it("stores an answer with the speed bonus", async () => {
		const t = setup();
		const { sessionId, player } = await quizWithPlayer(t);
		await advancePhase(t, sessionId);
		advance(5000);
		const result = await answer(t, sessionId, player, ["a"]);
		expect(result).toEqual({
			answerId: result.answerId,
			correct: true,
			score: 1250,
		});
		const { answers } = await bundle(t, sessionId);
		expect(answers.map(fields)).toEqual([
			{
				sessionId,
				participantId: player,
				questionId: "q1",
				selectedChoiceIds: ["a"],
				correct: true,
				score: 1250,
				answeredAt: T0 + 5000,
			},
		]);
	});

	it("pins that an answer in the same millisecond misses the bonus", async () => {
		const t = setup();
		const { sessionId, player } = await quizWithPlayer(t);
		await advancePhase(t, sessionId);
		await expect(answer(t, sessionId, player, ["a"])).resolves.toMatchObject({
			score: 1000,
		});
	});

	it("keeps the first answer to a question", async () => {
		const t = setup();
		const { sessionId, player } = await quizWithPlayer(t);
		await advancePhase(t, sessionId);
		const first = await answer(t, sessionId, player, ["b"]);
		await expect(answer(t, sessionId, player, ["a"])).resolves.toEqual(first);
		const { answers } = await bundle(t, sessionId);
		expect(answers).toHaveLength(1);
		expect(answers[0].selectedChoiceIds).toEqual(["b"]);
	});

	it("lets the host answer too", async () => {
		const t = setup();
		const { sessionId, hostId } = await newQuiz(t);
		await advancePhase(t, sessionId);
		advance(1);
		await expect(answer(t, sessionId, hostId, ["a"])).resolves.toMatchObject({
			correct: true,
		});
	});

	it("answers notInGame to an outsider and a kicked player", async () => {
		const t = setup();
		const { host, sessionId, hostId, player } = await quizWithPlayer(t);
		await advancePhase(t, sessionId);
		await expectCode(
			answer(t, sessionId, await outsider(t), ["a"]),
			"notInGame",
		);
		await host.mutation(api.sessions.kickParticipant, {
			sessionId,
			hostParticipantId: hostId,
			targetParticipantId: player,
		});
		await expectCode(answer(t, sessionId, player, ["a"]), "notInGame");
	});

	it("answers spectatorsCannotAnswer to a watcher", async () => {
		const t = setup();
		const { sessionId, joinCode } = await newQuiz(t);
		const watcher = await joinWithCode(t, joinCode, guestIdOf("watch"), {
			asSpectator: true,
		});
		await advancePhase(t, sessionId);
		await expectCode(
			answer(t, sessionId, watcher.participantId, ["a"]),
			"spectatorsCannotAnswer",
		);
	});

	it("answers questionClosed outside the question phase and without a state", async () => {
		const t = setup();
		const { sessionId, player } = await quizWithPlayer(t);
		await expectCode(answer(t, sessionId, player, ["a"]), "questionClosed");
		await advancePhase(t, sessionId);
		await advancePhase(t, sessionId);
		await expectCode(answer(t, sessionId, player, ["a"]), "questionClosed");
		const bare = await hostSession(t, "live-quiz", "room");
		await expectCode(
			answer(t, bare.sessionId, bare.hostId, ["a"]),
			"questionClosed",
		);
	});

	it("answers questionNotFound for an index past the end", async () => {
		const t = setup();
		const { sessionId, player, stateId } = await quizWithPlayer(t);
		await advancePhase(t, sessionId);
		await arrange(t, stateId, { currentQuestionIndex: 9 });
		await expectCode(answer(t, sessionId, player, ["a"]), "questionNotFound");
	});
});

describe("getBundle", () => {
	it("returns the fields clients read, nulls ahead of the state", async () => {
		const t = setup();
		const { sessionId } = await hostSession(t, "live-quiz", "room");
		const result = (await t.query(api.quiz.getBundle, {
			sessionId,
		})) as NonNullable<Awaited<ReturnType<typeof bundle>>>;
		expect(Object.keys(result).sort()).toEqual([
			"answers",
			"participants",
			"players",
			"quizSet",
			"quizState",
			"session",
			"winners",
		]);
		expect(result.quizState).toBeNull();
		expect(result.quizSet).toBeNull();
		expect(result.answers).toEqual([]);
		expect(result.players).toEqual([]);
		expect(result.winners).toEqual([]);
		expect(result.participants).toHaveLength(1);
	});

	it("is null for a missing session", async () => {
		const t = setup();
		await expect(
			t.query(api.quiz.getBundle, { sessionId: await deletedSessionId(t) }),
		).resolves.toBeNull();
	});

	it("pins that correct answers and everyone's picks ship during the question", async () => {
		const t = setup();
		const { sessionId, player } = await quizWithPlayer(t);
		await advancePhase(t, sessionId);
		await answer(t, sessionId, player, ["a"]);
		const { quizSet, answers, quizState } = await bundle(t, sessionId);
		expect(quizState?.phase).toBe("question");
		expect((quizSet as Doc<"quizSets">).questions[0].correctChoiceIds).toEqual([
			"a",
		]);
		expect(answers[0].selectedChoiceIds).toEqual(["a"]);
	});
});

describe("create", () => {
	it("returns a code a guest can type, and no link", async () => {
		const t = setup();
		const quizSetId = await createSet(t);
		const created = await signedInHost(t).mutation(api.quiz.create, {
			...HOSTED,
			quizSetId,
		});
		expect(created.shareToken).toBeUndefined();
		const joined = await joinWithCode(
			t,
			created.joinCode as string,
			guestIdOf("two"),
		);
		expect(joined.sessionId).toBe(created.sessionId);
	});

	it("needs an account to host, and leaves nothing behind without one", async () => {
		const t = setup();
		const quizSetId = await createSet(t);
		await expectCode(
			t.mutation(api.quiz.create, { ...HOSTED, quizSetId }),
			"signInToHost",
		);
		expect(await sessionCount(t)).toBe(0);
	});

	it("leaves no session behind when the quiz set is gone", async () => {
		const t = setup();
		const quizSetId = await createSet(t);
		await t.run((ctx) => ctx.db.delete(quizSetId));
		await expectCode(
			signedInHost(t).mutation(api.quiz.create, { ...HOSTED, quizSetId }),
			"quizSetNotFound",
		);
		expect(await sessionCount(t)).toBe(0);
	});
});

describe("ownership", () => {
	it("answers notInGame to anyone answering for another player", async () => {
		const t = setup();
		const { sessionId, hostId, player } = await quizWithPlayer(t);
		await advancePhase(t, sessionId);
		for (const caller of impostors(t, { userIds: [HOST_USER] })) {
			await expectCode(answer(caller, sessionId, player, ["a"]), "notInGame");
		}
		for (const caller of impostors(t, { guestIds: [guestIdOf("player")] })) {
			await expectCode(answer(caller, sessionId, hostId, ["a"]), "notInGame");
		}
		expect((await bundle(t, sessionId)).answers).toEqual([]);
	});
});
