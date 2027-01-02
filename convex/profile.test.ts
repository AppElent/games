import { collectAccountExport } from "@arcadeclub/core/account-export";
import {
	addDays,
	dailyPuzzle,
	utcDailyDate,
} from "@arcadeclub/core/sudoku-daily";
import { describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { createHostedSession } from "./lib/hostedSession";
import {
	advance,
	expectCode,
	freezeClock,
	getDoc,
	guestIdOf,
	HOST_USER,
	HOSTED,
	hostSession,
	type ParticipantId,
	type SessionId,
	setup,
	type T,
} from "./test.helpers";

freezeClock();

const OTHER_USER = "user_other";
const GUEST = guestIdOf("profile-guest");

const as = (t: T, subject = HOST_USER) => t.withIdentity({ subject });

function saveAvatar(
	t: T,
	avatar: Doc<"playerProfiles">["avatar"] & string,
	hue: Doc<"playerProfiles">["hue"] & string,
	subject = HOST_USER,
) {
	return as(t, subject).mutation(api.profile.save, {
		avatar,
		hue,
		expectedSubject: subject,
	});
}

/** A session this guest hosts, played to the end as `won` says. */
async function guestGame(
	t: T,
	gameType: Doc<"gameSessions">["gameType"],
	outcome: "won" | "lost" | "open",
) {
	return await t.run(async (ctx) => {
		const { session, participantId } = await createHostedSession(ctx, {
			gameType,
			joinMode: "solo",
			authPolicy: "guestAllowed",
			title: `${gameType} game`,
			displayName: "Noor",
			guestId: GUEST,
		});
		if (outcome !== "open") {
			await ctx.db.patch(session._id, {
				status: "completed",
				endedAt: Date.now(),
				winnerParticipantIds: outcome === "won" ? [participantId] : [],
			});
		}
		return { sessionId: session._id, participantId };
	});
}

async function sudokuBoard(
	t: T,
	sessionId: SessionId,
	board: Partial<Doc<"sudokuStates">> = {},
) {
	await t.run((ctx) =>
		ctx.db.insert("sudokuStates", {
			sessionId,
			difficulty: "medium",
			source: "generated",
			status: "active",
			givens: "0".repeat(81),
			digits: "0".repeat(81),
			cornerNotes: [],
			centerNotes: [],
			colors: [],
			autoCleanup: true,
			elapsedSeconds: 120,
			createdAt: Date.now(),
			updatedAt: Date.now(),
			...board,
		}),
	);
}

async function claimAll(t: T, subject = HOST_USER, guestId = GUEST) {
	let cursor: string | null = null;
	let claimed = 0;
	for (;;) {
		const page: { claimed: number; cursor: string; done: boolean } = await as(
			t,
			subject,
		).mutation(api.profile.claimGuest, {
			expectedSubject: subject,
			guestId,
			cursor,
		});
		claimed += page.claimed;
		if (page.done) return claimed;
		cursor = page.cursor;
	}
}

describe("profile.save and profile.get", () => {
	it("refuses a guest without an unguessable id and another account", async () => {
		const t = setup();
		await expectCode(
			t.mutation(api.profile.save, { avatar: "fox", hue: "pink" }),
			"guestIdInvalid",
		);
		await expectCode(
			t.mutation(api.profile.save, {
				avatar: "fox",
				hue: "pink",
				guestId: "guest_one",
			}),
			"guestIdInvalid",
		);
		await expectCode(
			as(t).mutation(api.profile.save, {
				avatar: "fox",
				hue: "pink",
				expectedSubject: OTHER_USER,
			}),
			"accountChanged",
		);
	});

	it("refuses a guest's save resent after sign-in, keeping the account's avatar", async () => {
		const t = setup();
		await saveAvatar(t, "fox", "pink");
		await expectCode(
			as(t).mutation(api.profile.save, {
				avatar: "owl",
				hue: "amber",
				guestId: GUEST,
			}),
			"accountChanged",
		);
		expect(await as(t).query(api.profile.get, {})).toEqual({
			avatar: "fox",
			hue: "pink",
			userId: HOST_USER,
		});
	});

	it("keeps one profile per account and per guest", async () => {
		const t = setup();
		expect(await as(t).query(api.profile.get, {})).toEqual({
			avatar: null,
			hue: null,
			userId: HOST_USER,
		});
		await saveAvatar(t, "fox", "pink");
		await saveAvatar(t, "owl", "cyan");
		await t.mutation(api.profile.save, {
			avatar: "robot",
			hue: "amber",
			guestId: GUEST,
		});
		expect(await as(t).query(api.profile.get, {})).toEqual({
			avatar: "owl",
			hue: "cyan",
			userId: HOST_USER,
		});
		expect(await t.query(api.profile.get, { guestId: GUEST })).toEqual({
			avatar: "robot",
			hue: "amber",
			userId: null,
		});
		// A signed-in caller sees their account's, whatever guest id they send.
		expect(await as(t).query(api.profile.get, { guestId: GUEST })).toEqual({
			avatar: "owl",
			hue: "cyan",
			userId: HOST_USER,
		});
		const rows = await t.run((ctx) => ctx.db.query("playerProfiles").collect());
		expect(rows).toHaveLength(2);
	});

	it("shows a new avatar at the other players' table at once", async () => {
		const t = setup();
		const { sessionId, hostId } = await hostSession(
			t,
			"beat-the-clock",
			"room",
		);
		const done = await hostSession(t, "chess", "solo");
		await t.run((ctx) => ctx.db.patch(done.sessionId, { status: "completed" }));
		await saveAvatar(t, "crown", "violet");
		const bundle = await t.query(api.sessions.getBundle, { sessionId });
		expect(bundle?.participants.find((p) => p._id === hostId)).toMatchObject({
			avatar: "crown",
			hue: "violet",
		});
		// A finished game keeps the avatar the player had in it.
		expect(await getDoc(t, done.hostId)).not.toHaveProperty("avatar");
	});

	it("starts every new seat with the player's avatar, a guest's too", async () => {
		const t = setup();
		await saveAvatar(t, "fox", "green");
		const signedIn = await hostSession(t, "chess", "solo");
		expect(await getDoc(t, signedIn.hostId)).toMatchObject({
			avatar: "fox",
			hue: "green",
		});
		await t.mutation(api.profile.save, {
			avatar: "cat",
			hue: "pink",
			guestId: GUEST,
		});
		const guest = await guestGame(t, "chess", "open");
		expect(await getDoc(t, guest.participantId)).toMatchObject({
			avatar: "cat",
			hue: "pink",
		});
		// The guest id stays private.
		const bundle = await t.query(api.sessions.getBundle, {
			sessionId: guest.sessionId,
		});
		expect(bundle?.participants[0]).not.toHaveProperty("guestId");
	});
});

describe("profile.overview", () => {
	it("is null for a guest", async () => {
		const t = setup();
		expect(await t.query(api.profile.overview, {})).toBeNull();
	});

	it("is empty for a new account", async () => {
		const t = setup();
		expect(await as(t).query(api.profile.overview, {})).toEqual({
			userId: HOST_USER,
			since: null,
			stats: {
				gamesPlayed: 0,
				wins: 0,
				playedMost: null,
				games: [],
				bestSudoku: {},
				bestYatzy: null,
				bestStreak: 0,
			},
			recent: [],
		});
	});

	it("counts finished games and lists them newest first with the others", async () => {
		const t = setup();
		const room = await hostSession(t, "hitster", "room");
		const joined = await as(t, OTHER_USER).mutation(api.sessions.joinByCode, {
			joinCode: room.joinCode ?? "",
			displayName: "Daan",
		});
		await as(t, OTHER_USER).mutation(api.profile.save, {
			avatar: "frog",
			hue: "green",
			expectedSubject: OTHER_USER,
		});
		await t.run((ctx) =>
			ctx.db.patch(room.sessionId, {
				status: "completed",
				endedAt: Date.now(),
				winnerParticipantIds: [joined.participantId as ParticipantId],
			}),
		);
		advance(1000);
		const puzzle = await hostSession(t, "sudoku", "solo");
		await sudokuBoard(t, puzzle.sessionId, {
			status: "completed",
			elapsedSeconds: 588,
		});
		await t.run((ctx) =>
			ctx.db.patch(puzzle.sessionId, {
				status: "completed",
				endedAt: Date.now(),
			}),
		);
		const overview = await as(t).query(api.profile.overview, {});
		expect(overview?.stats).toMatchObject({
			gamesPlayed: 2,
			wins: 0,
			bestSudoku: { medium: 588 },
		});
		expect(
			overview?.recent.map((game) => [game.gameType, game.result]),
		).toEqual([
			["sudoku", "solved"],
			["hitster", "lost"],
		]);
		expect(overview?.recent[1]).toMatchObject({
			players: [{ name: "Daan", avatar: "frog", hue: "green" }],
			otherPlayers: 1,
		});
	});

	it("shows a Killer solve's time without counting it towards a best time", async () => {
		const t = setup();
		const puzzle = await hostSession(t, "sudoku", "solo");
		await sudokuBoard(t, puzzle.sessionId, {
			status: "completed",
			elapsedSeconds: 588,
			variant: "killer",
		});
		await t.run((ctx) =>
			ctx.db.patch(puzzle.sessionId, {
				status: "completed",
				endedAt: Date.now(),
			}),
		);
		const overview = await as(t).query(api.profile.overview, {});
		expect(overview?.stats.gamesPlayed).toBe(1);
		expect(overview?.stats.bestSudoku).toEqual({});
		expect(overview?.recent[0]).toMatchObject({
			result: "solved",
			seconds: 588,
		});
	});

	it.each([
		["yatzy", { sheets: [{ ones: 3 }, { ones: 5 }, { ones: 3 }] }, 2, [1]],
		["tienduizend", { scores: [200, 900, 500] }, 3, [1]],
		["mexen", { penalties: [2, 3, 0], eliminated: [1, 0] }, 2, [2]],
		["liars-dice", { outIn: [3, 3, null] }, 2, [2]],
		["pesten", { hands: [["h2"], ["h3"], []] }, 2, [2]],
		["jokeren", { scores: [[20, 10, 5]] }, 3, [2]],
		["eenentwintigen", { results: [[3, 3, 1]] }, 1, [0, 1]],
		["hartenjagen", { scores: [[4, 4, 8]] }, 1, [0, 1]],
		["boerenbridge", { scores: [[4, 4, 8]] }, 2, [2]],
		["klaverjassen", { scores: [[50, 112, 50, 112]] }, 2, [1, 3]],
	] as const)(
		"ranks %s against computers, sharing ties",
		async (gameId, final, position, winners) => {
			const t = setup();
			const { createDiceGame, getDiceGame, isDiceGameId } = await import(
				"@arcadeclub/core/dice/engine"
			);
			const { createCardGame, getCardGame } = await import(
				"@arcadeclub/core/cards/engine"
			);
			const { sessionId, hostId } = await hostSession(
				t,
				isDiceGameId(gameId) ? "dice-games" : "card-games",
				"room",
			);
			const size = gameId === "klaverjassen" ? 4 : 3;
			const game = isDiceGameId(gameId)
				? createDiceGame(getDiceGame(gameId), [], size)
				: createCardGame(getCardGame(gameId), [], size);
			await t.run(async (ctx) => {
				await ctx.db.insert("cardGameStates", {
					sessionId,
					gameId,
					options: [],
					seats: [
						{ participantId: hostId, autopilot: false },
						{ botIndex: 0, autopilot: true },
						{ botIndex: 1, autopilot: true },
						...(size === 4 ? [{ botIndex: 2, autopilot: true }] : []),
					],
					status: "finished",
					game: {
						...game,
						...final,
						phase: "finished",
						winners,
					},
					version: 1,
					createdAt: 0,
					updatedAt: 0,
				});
				await ctx.db.patch(sessionId, { status: "completed", endedAt: 1 });
			});
			expect(
				(await as(t).query(api.profile.overview, {}))?.recent[0]?.placement,
			).toEqual({ position, count: size === 4 ? 2 : 3 });
		},
	);

	it("reranks a table after a removed leader, keeping the computers", async () => {
		const t = setup();
		const { sessionId, hostId, joinCode } = await hostSession(
			t,
			"dice-games",
			"room",
		);
		const joined = await as(t, OTHER_USER).mutation(api.sessions.joinByCode, {
			joinCode: joinCode ?? "",
			displayName: "Daan",
		});
		const removed = joined.participantId as ParticipantId;
		const { createDiceGame, DICE_GAMES } = await import(
			"@arcadeclub/core/dice/engine"
		);
		await t.run(async (ctx) => {
			await ctx.db.patch(removed, { kickedAt: Date.now() - 1 });
			await ctx.db.insert("cardGameStates", {
				sessionId,
				gameId: "yatzy",
				options: [],
				seats: [
					{ participantId: hostId, autopilot: false },
					{ participantId: removed, autopilot: false },
					{ botIndex: 0, autopilot: true },
					{ botIndex: 1, autopilot: true },
				],
				status: "finished",
				game: {
					...createDiceGame(DICE_GAMES.yatzy, [], 4),
					phase: "finished",
					sheets: [4, 5, 1, 2].map((ones) => ({ ones })),
					winners: [0],
				},
				version: 1,
				createdAt: 0,
				updatedAt: 0,
			});
			await ctx.db.patch(sessionId, {
				status: "completed",
				endedAt: Date.now(),
			});
		});
		expect(
			(await as(t).query(api.profile.overview, {}))?.recent[0]?.placement,
		).toEqual({ position: 1, count: 3 });
	});

	it.each(["beat-the-clock", "hitster", "live-quiz"] as const)(
		"ranks %s by its final standings",
		async (gameType) => {
			const t = setup();
			const room =
				gameType === "beat-the-clock"
					? await as(t).mutation(api.beatTheClock.create, {
							...HOSTED,
							packId: "everyday",
							locale: "en",
							turnSeconds: 30,
							target: 20,
							teamCount: 3,
						})
					: gameType === "hitster"
						? await as(t).mutation(api.hitster.create, {
								...HOSTED,
								mode: "original",
								packId: "normal",
								targetCards: 5,
								turnTimerSeconds: 30,
								playbackMode: "hostDevice",
							})
						: await hostSession(t, "live-quiz", "room");
			const { sessionId } = room;
			const players: ParticipantId[] = [];
			for (const user of [OTHER_USER, "p2", "p3"]) {
				const joined = await as(t, user).mutation(api.sessions.joinByCode, {
					joinCode: room.joinCode ?? "",
					displayName: user,
				});
				players.push(joined.participantId as ParticipantId);
			}
			await t.run(async (ctx) => {
				if (gameType === "live-quiz") {
					await ctx.db.insert("liveQuizStates", {
						sessionId,
						phase: "finished",
						currentQuestionIndex: 1,
						showCorrectAnswer: true,
						players,
						standings: players.map((participantId, i) => ({
							participantId,
							score: [2, 4, 2][i],
						})),
					});
				} else if (gameType === "beat-the-clock") {
					const state = await ctx.db
						.query("beatTheClockStates")
						.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
						.unique();
					if (!state) throw new Error("Missing clock");
					await ctx.db.patch(state._id, {
						phase: "finished",
						scores: [2, 4, 2],
						members: players.map((participantId, team) => ({
							participantId,
							team,
							order: team,
						})),
					});
				} else {
					const state = await ctx.db
						.query("hitsterGameStates")
						.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
						.unique();
					if (!state) throw new Error("Missing timeline");
					await ctx.db.patch(state._id, {
						phase: "finished",
						turnOrder: players,
						timelines: players.map((participantId, i) => ({
							participantId,
							cardIds: i === 2 ? ["a"] : ["a", "b"],
						})),
						tokens: players.map((participantId, i) => ({
							participantId,
							tokens: i === 1 ? 2 : 1,
						})),
					});
				}
				await ctx.db.patch(sessionId, {
					status: "completed",
					endedAt: Date.now(),
					winnerParticipantIds: [players[gameType === "hitster" ? 0 : 1]],
				});
			});
			expect(
				(await as(t, OTHER_USER).query(api.profile.overview, {}))?.recent[0]
					?.placement,
			).toEqual({ position: gameType === "hitster" ? 1 : 2, count: 3 });
			if (gameType === "hitster") {
				expect(
					(await as(t, "p2").query(api.profile.overview, {}))?.recent[0]
						?.placement,
				).toEqual({ position: 1, count: 3 });
				expect(
					(await as(t, "p3").query(api.profile.overview, {}))?.recent[0]
						?.placement,
				).toEqual({ position: 3, count: 3 });
			}
			if (gameType === "beat-the-clock") {
				await t.run(async (ctx) => {
					const state = await ctx.db
						.query("beatTheClockStates")
						.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
						.unique();
					if (!state) throw new Error("Missing clock");
					await ctx.db.patch(state._id, {
						scores: [2, 4],
						teamCount: 2,
						members: state.members.map((member) => ({
							...member,
							team: member.team % 2,
						})),
					});
				});
				expect(
					(await as(t, OTHER_USER).query(api.profile.overview, {}))?.recent[0]
						?.placement,
				).toEqual({ position: 2, count: 2 });
			}
			if (gameType !== "beat-the-clock") {
				// Removing a player during play leaves just two competitors.
				await t.run((ctx) =>
					ctx.db.patch(players[1], { kickedAt: Date.now() - 1 }),
				);
				const remaining = (
					await as(t, OTHER_USER).query(api.profile.overview, {})
				)?.recent[0];
				expect(remaining?.otherPlayers).toBe(1);
				expect(remaining?.placement).toBeUndefined();
				await t.run((ctx) => ctx.db.patch(players[1], { kickedAt: undefined }));
				expect(
					(await as(t, OTHER_USER).query(api.profile.overview, {}))?.recent[0]
						?.placement,
				).toEqual({ position: gameType === "hitster" ? 1 : 2, count: 3 });
			}
			if (gameType === "live-quiz") {
				const host = (await as(t).query(api.profile.overview, {}))?.recent[0];
				expect(host?.result).toBe("hosted");
				expect(host?.placement).toBeUndefined();
				await t.run(async (ctx) => {
					const quiz = await ctx.db
						.query("liveQuizStates")
						.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
						.unique();
					if (!quiz) throw new Error("Missing quiz");
					await ctx.db.patch(quiz._id, { standings: undefined });
					for (const row of quiz.standings ?? [])
						await ctx.db.insert("liveQuizAnswers", {
							...row,
							sessionId,
							questionId: "q",
							selectedChoiceIds: ["a"],
							correct: true,
							answeredAt: 1,
						});
				});
				expect(
					(await as(t, OTHER_USER).query(api.profile.overview, {}))?.recent[0]
						?.placement,
				).toEqual({ position: 2, count: 3 });

				await t.run(async (ctx) => {
					for (let i = 3; i < 501; i++)
						await ctx.db.insert("liveQuizAnswers", {
							sessionId,
							participantId: players[i % 3],
							questionId: String(i),
							selectedChoiceIds: ["a"],
							correct: false,
							score: 0,
							answeredAt: i,
						});
				});
				const row = (await as(t, OTHER_USER).query(api.profile.overview, {}))
					?.recent[0];
				expect(row?.result).toBe("lost");
				expect(row?.placement).toBeUndefined();
				// No correct answers means no winner, even with a complete scoreboard.
				await t.run(async (ctx) => {
					const state = await ctx.db
						.query("liveQuizStates")
						.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
						.unique();
					if (!state) throw new Error("Missing quiz");
					await ctx.db.patch(state._id, {
						standings: players.map((participantId) => ({
							participantId,
							score: 0,
						})),
					});
					await ctx.db.patch(sessionId, { winnerParticipantIds: [] });
				});
				const scoreless = (
					await as(t, OTHER_USER).query(api.profile.overview, {})
				)?.recent[0];
				expect(scoreless?.result).toBe("finished");
				expect(scoreless?.placement).toBeUndefined();
			}
		},
	);
	it("counts a live quiz for those who answered, not its host", async () => {
		const t = setup();
		const quiz = await hostSession(t, "live-quiz", "room");
		const joined = await as(t, OTHER_USER).mutation(api.sessions.joinByCode, {
			joinCode: quiz.joinCode ?? "",
			displayName: "Daan",
		});
		await t.run(async (ctx) => {
			await ctx.db.insert("liveQuizAnswers", {
				sessionId: quiz.sessionId,
				participantId: joined.participantId as ParticipantId,
				questionId: "q1",
				selectedChoiceIds: ["a"],
				correct: true,
				score: 100,
				answeredAt: Date.now(),
			});
			await ctx.db.patch(quiz.sessionId, {
				status: "completed",
				endedAt: Date.now(),
				winnerParticipantIds: [joined.participantId as ParticipantId],
			});
		});
		const host = await as(t).query(api.profile.overview, {});
		expect(host?.stats).toMatchObject({ gamesPlayed: 0, wins: 0 });
		// Still in recent games, so the host can open the quiz's report.
		expect(host?.recent).toHaveLength(1);
		expect(host?.recent[0]).toMatchObject({
			result: "hosted",
			otherPlayers: 1,
		});
		const player = await as(t, OTHER_USER).query(api.profile.overview, {});
		expect(player?.stats).toMatchObject({ gamesPlayed: 1, wins: 1 });
		expect(player?.recent[0]).toMatchObject({ players: [], otherPlayers: 0 });
	});

	it("reads older quizzes without their answers, within Convex's limits", async () => {
		// Lowered from Convex's 32,000 to keep the test small: the profile reads
		// about 300 documents here, and the quizzes' 500 answers would pass it.
		const t = setup({ documentsRead: 500 });
		for (let quiz = 0; quiz < 10; quiz += 1) {
			const room = await hostSession(t, "live-quiz", "room");
			await t.run(async (ctx) => {
				const hostRow = await ctx.db.get(room.hostId);
				if (!hostRow) throw new Error("no host row");
				const { _id, _creationTime, ...row } = hostRow;
				const players = [];
				for (let seat = 0; seat < 10; seat += 1) {
					players.push(
						await ctx.db.insert("sessionParticipants", {
							...row,
							userId: seat === 0 ? OTHER_USER : undefined,
							guestId: seat === 0 ? undefined : guestIdOf(`p${quiz}-${seat}`),
							displayName: `Player ${seat}`,
							role: "player",
						}),
					);
				}
				for (const participantId of players) {
					for (let question = 0; question < 5; question += 1) {
						await ctx.db.insert("liveQuizAnswers", {
							sessionId: room.sessionId,
							participantId,
							questionId: `q${question}`,
							selectedChoiceIds: ["a"],
							correct: true,
							score: 100,
							answeredAt: Date.now(),
						});
					}
				}
				// Finished before quizzes kept their players.
				await ctx.db.insert("liveQuizStates", {
					sessionId: room.sessionId,
					phase: "finished",
					currentQuestionIndex: 4,
					showCorrectAnswer: true,
				});
				await ctx.db.patch(room.sessionId, {
					status: "completed",
					endedAt: Date.now(),
					winnerParticipantIds: [players[0] as ParticipantId],
				});
			});
		}
		const overview = await as(t, OTHER_USER).query(api.profile.overview, {});
		expect(overview?.stats).toMatchObject({ gamesPlayed: 10, wins: 10 });
		expect(overview?.recent[0]).toMatchObject({
			result: "won",
			otherPlayers: 9,
		});
	});

	it("lists the latest finished games, not the latest joined", async () => {
		const t = setup();
		const chess = await hostSession(t, "chess", "solo");
		for (let i = 0; i < 20; i += 1) {
			advance(1000);
			const game = await hostSession(t, "hitster", "solo");
			await t.run((ctx) =>
				ctx.db.patch(game.sessionId, {
					status: "completed",
					endedAt: Date.now(),
				}),
			);
		}
		advance(1000);
		await t.run((ctx) =>
			ctx.db.patch(chess.sessionId, {
				status: "completed",
				endedAt: Date.now(),
			}),
		);
		const overview = await as(t).query(api.profile.overview, {});
		expect(overview?.recent).toHaveLength(20);
		expect(overview?.recent[0]?.gameType).toBe("chess");
	});

	it("reads the best Yatzy total and the best daily streak", async () => {
		const t = setup();
		const { sessionId, hostId } = await hostSession(t, "dice-games", "solo");
		await t.run(async (ctx) => {
			const { createDiceGame, DICE_GAMES } = await import(
				"@arcadeclub/core/dice/engine"
			);
			const game = createDiceGame(DICE_GAMES.yatzy, [], 1);
			game.sheets[0] = { ones: 3, sixes: 24, yatzy: 50 };
			await ctx.db.insert("cardGameStates", {
				sessionId,
				gameId: "yatzy",
				options: [],
				seats: [{ participantId: hostId, autopilot: false }],
				status: "finished",
				game,
				version: 1,
				createdAt: 0,
				updatedAt: 0,
			});
			await ctx.db.patch(sessionId, { status: "completed", endedAt: 1 });
			await ctx.db.insert("sudokuDailyResults", {
				userId: HOST_USER,
				date: "2026-01-01",
				startedAt: 0,
				counted: true,
				streak: 7,
				updatedAt: 0,
			});
		});
		const overview = await as(t).query(api.profile.overview, {});
		expect(overview?.stats.bestYatzy).toBe(77);
		expect(overview?.stats.bestStreak).toBe(7);
	});

	it.each([
		["dice-games", "mexen", 1],
		["card-games", "pesten", 0],
	] as const)(
		"shows the seats and winner of %s in results and history",
		async (type, variant, winner) => {
			const t = setup();
			const { sessionId, hostId } = await hostSession(t, type, "solo");
			expect(
				await t.query(api.profile.resultDetails, { sessionId }),
			).toBeNull();
			await t.run(async (ctx) => {
				const { createDiceGame, DICE_GAMES } = await import(
					"@arcadeclub/core/dice/engine"
				);
				const { createCardGame, CARD_GAMES } = await import(
					"@arcadeclub/core/cards/engine"
				);
				const game =
					variant === "mexen"
						? createDiceGame(DICE_GAMES.mexen, [], 2)
						: createCardGame(CARD_GAMES.pesten, [], 2);
				await ctx.db.insert("cardGameStates", {
					sessionId,
					gameId: variant,
					options: [],
					seats: [
						{ participantId: hostId, autopilot: false },
						{ botIndex: 0, autopilot: true },
					],
					status: "finished",
					game: { ...game, phase: "finished", winners: [winner] },
					version: 1,
					createdAt: 0,
					updatedAt: 0,
				});
				await ctx.db.patch(sessionId, { status: "completed", endedAt: 1 });
			});
			const details = await t.query(api.profile.resultDetails, { sessionId });
			expect(details).toMatchObject({
				variant,
				players: [
					{ participantId: hostId, name: "Host", won: winner === 0 },
					{ participantId: null, botIndex: 0, won: winner === 1 },
				],
			});
			expect(await t.query(api.profile.results, { sessionId })).toEqual(
				details?.players,
			);
			const overview = await as(t).query(api.profile.overview, {});
			expect(overview?.recent[0]).toMatchObject({
				variant,
				result: winner === 0 ? "won" : "lost",
				players: [{ name: null, botIndex: 0, avatar: null, hue: null }],
				otherPlayers: 1,
			});
		},
	);

	it("leaves out a card or dice table joined without a seat", async () => {
		const t = setup();
		const { sessionId, hostId, joinCode } = await hostSession(
			t,
			"dice-games",
			"room",
		);
		const late = await as(t, OTHER_USER).mutation(api.sessions.joinByCode, {
			joinCode: joinCode ?? "",
			displayName: "Daan",
		});
		expect(late.participantId).toBeTruthy();
		await t.run(async (ctx) => {
			const { createDiceGame, DICE_GAMES } = await import(
				"@arcadeclub/core/dice/engine"
			);
			const game = createDiceGame(DICE_GAMES.mexen, [], 2);
			await ctx.db.insert("cardGameStates", {
				sessionId,
				gameId: "mexen",
				options: [],
				seats: [
					{ participantId: hostId, autopilot: false },
					{ botIndex: 0, autopilot: true },
				],
				status: "finished",
				game: { ...game, phase: "finished", winners: [1] },
				version: 1,
				createdAt: 0,
				updatedAt: 0,
			});
			await ctx.db.patch(sessionId, { status: "completed", endedAt: 1 });
		});
		const late_ = await as(t, OTHER_USER).query(api.profile.overview, {});
		expect(late_?.stats.gamesPlayed).toBe(0);
		expect(late_?.recent).toEqual([]);
		const host = await as(t).query(api.profile.overview, {});
		expect(host?.stats.gamesPlayed).toBe(1);
		expect(host?.recent[0]).toMatchObject({ result: "lost", otherPlayers: 1 });
		const results = await t.query(api.profile.results, { sessionId });
		expect(results).toEqual([
			expect.objectContaining({ participantId: hostId, won: false }),
			expect.objectContaining({ participantId: null, botIndex: 0, won: true }),
		]);
	});

	it("leaves out who joined Music Timeline after its start", async () => {
		const t = setup();
		const host = as(t);
		const {
			sessionId,
			participantId: hostId,
			joinCode,
		} = await host.mutation(api.hitster.create, {
			...HOSTED,
			mode: "original",
			packId: "normal",
			targetCards: 5,
			turnTimerSeconds: 30,
			playbackMode: "hostDevice",
		});
		const join = (subject: string, displayName: string) =>
			as(t, subject).mutation(api.sessions.joinByCode, {
				joinCode: joinCode ?? "",
				displayName,
			});
		await join(OTHER_USER, "Daan");
		await t.mutation(api.hitster.start, { sessionId, participantId: hostId });
		await join("user_late", "Sam");
		await t.run((ctx) =>
			ctx.db.patch(sessionId, {
				status: "completed",
				endedAt: 1,
				winnerParticipantIds: [hostId],
			}),
		);
		const late = await as(t, "user_late").query(api.profile.overview, {});
		expect(late?.stats.gamesPlayed).toBe(0);
		expect(late?.recent).toEqual([]);
		const daan = await as(t, OTHER_USER).query(api.profile.overview, {});
		expect(daan?.stats).toMatchObject({ gamesPlayed: 1, wins: 0 });
		expect(daan?.recent[0]).toMatchObject({ result: "lost", otherPlayers: 1 });
		const results = await t.query(api.profile.results, { sessionId });
		expect(results?.map((player) => [player.name, player.won])).toEqual([
			["Host", true],
			["Daan", false],
		]);
	});

	it("credits a co-op Music Timeline team's win and loss to all of it", async () => {
		const t = setup();
		for (const coopResult of ["won", "lost"] as const) {
			const {
				sessionId,
				participantId: hostId,
				joinCode,
			} = await as(t).mutation(api.hitster.create, {
				...HOSTED,
				mode: "coop",
				packId: "normal",
				targetCards: 5,
				turnTimerSeconds: 30,
				playbackMode: "hostDevice",
			});
			await as(t, OTHER_USER).mutation(api.sessions.joinByCode, {
				joinCode: joinCode ?? "",
				displayName: "Daan",
			});
			await as(t, "user_third").mutation(api.sessions.joinByCode, {
				joinCode: joinCode ?? "",
				displayName: "Sam",
			});
			await t.mutation(api.hitster.start, { sessionId, participantId: hostId });
			await t.run(async (ctx) => {
				const state = await ctx.db
					.query("hitsterGameStates")
					.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
					.unique();
				if (!state) throw new Error("no state");
				await ctx.db.patch(state._id, { phase: "finished", coopResult });
				await ctx.db.patch(sessionId, {
					status: "completed",
					endedAt: coopResult === "won" ? 1 : 2,
					winnerParticipantIds: [],
				});
			});
		}
		const daan = await as(t, OTHER_USER).query(api.profile.overview, {});
		expect(daan?.recent.map((game) => game.placement)).toEqual([
			undefined,
			undefined,
		]);
		expect(daan?.stats).toMatchObject({ gamesPlayed: 2, wins: 1 });
		expect(daan?.recent.map((game) => game.result)).toEqual(["lost", "won"]);
	});

	it("leaves out who joined Beat the Clock or Signal Words without a team", async () => {
		const t = setup();
		const clock = await as(t).mutation(api.beatTheClock.create, {
			...HOSTED,
			packId: "everyday",
			locale: "en",
			turnSeconds: 30,
			target: 20,
			teamCount: 2,
		});
		const signal = await as(t).mutation(api.signalWords.create, HOSTED);
		for (const room of [clock, signal]) {
			for (const [subject, displayName] of [
				[OTHER_USER, "Daan"],
				["user_late", "Sam"],
			]) {
				await as(t, subject).mutation(api.sessions.joinByCode, {
					joinCode: room.joinCode ?? "",
					displayName,
				});
			}
		}
		await t.run(async (ctx) => {
			const seats = async (sessionId: SessionId) =>
				(
					await ctx.db
						.query("sessionParticipants")
						.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
						.collect()
				).filter((row) => row.userId !== "user_late");
			const [host, daan] = await seats(clock.sessionId);
			const late = (
				await ctx.db
					.query("sessionParticipants")
					.withIndex("by_session", (q) => q.eq("sessionId", clock.sessionId))
					.collect()
			).find((row) => row.userId === "user_late");
			if (!late) throw new Error("no late row");
			const state = await ctx.db
				.query("beatTheClockStates")
				.withIndex("by_session", (q) => q.eq("sessionId", clock.sessionId))
				.unique();
			if (!state) throw new Error("no state");
			// Stored before `played` was kept: who left the lobby is in `left`.
			await ctx.db.patch(state._id, {
				phase: "finished",
				members: [
					{ participantId: host._id, team: 0, order: 0 },
					{ participantId: daan._id, team: 1, order: 1 },
				],
				left: [late._id],
				played: undefined,
			});
			await ctx.db.patch(clock.sessionId, {
				status: "completed",
				endedAt: 1,
				winnerParticipantIds: [host._id],
			});
			const [signalHost, signalDaan] = await seats(signal.sessionId);
			await ctx.db.patch(signalHost._id, { seat: "red-clue" });
			await ctx.db.patch(signalDaan._id, { seat: "blue" });
			await ctx.db.patch(signal.sessionId, {
				status: "completed",
				endedAt: 2,
				winnerParticipantIds: [signalHost._id],
			});
		});
		const late = await as(t, "user_late").query(api.profile.overview, {});
		expect(late?.stats.gamesPlayed).toBe(0);
		// Not a quiz host either: nothing to list.
		expect(late?.recent).toEqual([]);
		const daan = await as(t, OTHER_USER).query(api.profile.overview, {});
		expect(daan?.stats).toMatchObject({ gamesPlayed: 2, wins: 0 });
		expect(daan?.recent.map((game) => game.otherPlayers)).toEqual([1, 1]);
		for (const { sessionId } of [clock, signal]) {
			const results = await t.query(api.profile.results, { sessionId });
			expect(results?.map((player) => player.name)).toEqual(["Host", "Daan"]);
		}
	});

	it("counts who played Beat the Clock and left, not who left its lobby", async () => {
		const t = setup();
		const clock = await as(t).mutation(api.beatTheClock.create, {
			...HOSTED,
			packId: "everyday",
			locale: "en",
			turnSeconds: 30,
			target: 20,
			teamCount: 2,
		});
		const users = [
			[OTHER_USER, "Daan"],
			["user_quit", "Quinn"],
			["user_lobby", "Lou"],
			["user_removed", "Rae"],
		] as const;
		for (const [subject, displayName] of users) {
			await as(t, subject).mutation(api.sessions.joinByCode, {
				joinCode: clock.joinCode ?? "",
				displayName,
			});
		}
		await t.run(async (ctx) => {
			const rows = await ctx.db
				.query("sessionParticipants")
				.withIndex("by_session", (q) => q.eq("sessionId", clock.sessionId))
				.collect();
			const id = (userId: string) => {
				const row = rows.find((entry) => entry.userId === userId);
				if (!row) throw new Error(`no ${userId}`);
				return row._id;
			};
			const state = await ctx.db
				.query("beatTheClockStates")
				.withIndex("by_session", (q) => q.eq("sessionId", clock.sessionId))
				.unique();
			if (!state) throw new Error("no state");
			await ctx.db.patch(id("user_removed"), { kickedAt: 1 });
			await ctx.db.patch(state._id, {
				phase: "finished",
				members: [
					{ participantId: id("user_removed"), team: 1, order: 2 },
					{ participantId: id(HOST_USER), team: 0, order: 0 },
					{ participantId: id(OTHER_USER), team: 1, order: 1 },
				],
				left: [id("user_lobby"), id("user_quit")],
				played: [id(HOST_USER), id(OTHER_USER), id("user_quit")],
			});
			await ctx.db.patch(clock.sessionId, {
				status: "completed",
				endedAt: 1,
				winnerParticipantIds: [id(HOST_USER)],
			});
		});
		const details = await t.query(api.profile.resultDetails, {
			sessionId: clock.sessionId,
		});
		expect(details?.clockTeams).toEqual([
			[details?.players[0]?.participantId],
			[details?.players[1]?.participantId],
		]);
		expect(details?.players).toEqual(
			await t.query(api.profile.results, { sessionId: clock.sessionId }),
		);
		const lobby = await as(t, "user_lobby").query(api.profile.overview, {});
		expect(lobby?.stats.gamesPlayed).toBe(0);
		const quit = await as(t, "user_quit").query(api.profile.overview, {});
		expect(quit?.stats).toMatchObject({ gamesPlayed: 1, wins: 0 });
		expect(quit?.recent[0]?.result).toBe("lost");
		const results = await t.query(api.profile.results, {
			sessionId: clock.sessionId,
		});
		expect(results?.map((player) => player.name)).toEqual([
			"Host",
			"Daan",
			"Quinn",
		]);
	});

	it("credits a duel to its seats, also a seat whose row still says watcher", async () => {
		const t = setup();
		const chess = await as(t).mutation(api.chess.create, {
			...HOSTED,
			timeControl: "untimed",
			hostColor: "white",
		});
		await t.run(async (ctx) => {
			const hostRow = await ctx.db.get(chess.participantId);
			if (!hostRow) throw new Error("no host row");
			const { _id, _creationTime, ...row } = hostRow;
			// A row seated before seating a watcher made them a player.
			const daanId = await ctx.db.insert("sessionParticipants", {
				...row,
				userId: OTHER_USER,
				guestId: undefined,
				displayName: "Daan",
				role: "watcher",
				seat: "black",
			});
			const state = await ctx.db
				.query("chessGameStates")
				.withIndex("by_session", (q) => q.eq("sessionId", chess.sessionId))
				.unique();
			if (!state) throw new Error("no state");
			await ctx.db.patch(state._id, { blackParticipantId: daanId });
			await ctx.db.patch(chess.sessionId, {
				status: "completed",
				endedAt: 1,
				winnerParticipantIds: [daanId],
			});
		});
		const daan = await as(t, OTHER_USER).query(api.profile.overview, {});
		expect(daan?.stats).toMatchObject({ gamesPlayed: 1, wins: 1 });
		const results = await t.query(api.profile.results, {
			sessionId: chess.sessionId,
		});
		expect(results?.map(({ name, won }) => [name, won])).toEqual([
			["Host", false],
			["Daan", true],
		]);
	});

	it("keeps a quiz's history when its hosting moves", async () => {
		const t = setup();
		const quiz = await hostSession(t, "live-quiz", "room");
		const joined = await as(t, OTHER_USER).mutation(api.sessions.joinByCode, {
			joinCode: quiz.joinCode ?? "",
			displayName: "Daan",
		});
		const daanId = joined.participantId as ParticipantId;
		await t.run(async (ctx) => {
			await ctx.db.insert("liveQuizAnswers", {
				sessionId: quiz.sessionId,
				participantId: daanId,
				questionId: "q1",
				selectedChoiceIds: ["a"],
				correct: true,
				score: 100,
				answeredAt: 1,
			});
			// Its players, as the quiz keeps them when it ends.
			await ctx.db.insert("liveQuizStates", {
				sessionId: quiz.sessionId,
				phase: "finished",
				currentQuestionIndex: 0,
				showCorrectAnswer: true,
				players: [daanId],
			});
			await ctx.db.patch(quiz.sessionId, {
				status: "completed",
				endedAt: 1,
				winnerParticipantIds: [daanId],
			});
		});
		await expectCode(
			as(t).mutation(api.sessions.transferHost, {
				sessionId: quiz.sessionId,
				hostParticipantId: quiz.hostId,
				guestId: HOSTED.guestId,
				targetParticipantId: daanId,
			}),
			"gameAlreadyFinished",
		);
		// Handed over during the quiz: who answered still played it.
		await t.run(async (ctx) => {
			await ctx.db.patch(daanId, { role: "host" });
			await ctx.db.patch(quiz.hostId, { role: "player" });
		});
		const daan = await as(t, OTHER_USER).query(api.profile.overview, {});
		expect(daan?.stats).toMatchObject({ gamesPlayed: 1, wins: 1 });
		expect(daan?.recent[0]?.result).toBe("won");
		const host = await as(t).query(api.profile.overview, {});
		expect(host?.stats.gamesPlayed).toBe(0);
		const results = await t.query(api.profile.results, {
			sessionId: quiz.sessionId,
		});
		expect(results?.map((player) => player.name)).toEqual(["Daan"]);
	});

	it("keeps a finished game's result when the host removes a player after it", async () => {
		const t = setup();
		const quiz = await hostSession(t, "live-quiz", "room");
		const joined = await as(t, OTHER_USER).mutation(api.sessions.joinByCode, {
			joinCode: quiz.joinCode ?? "",
			displayName: "Daan",
		});
		const daanId = joined.participantId as ParticipantId;
		await t.run(async (ctx) => {
			await ctx.db.insert("liveQuizAnswers", {
				sessionId: quiz.sessionId,
				participantId: daanId,
				questionId: "q1",
				selectedChoiceIds: ["a"],
				correct: true,
				score: 100,
				answeredAt: 1,
			});
			await ctx.db.patch(quiz.sessionId, {
				status: "completed",
				endedAt: 5,
				winnerParticipantIds: [daanId],
			});
		});
		advance(1000);
		await as(t).mutation(api.sessions.kickParticipant, {
			sessionId: quiz.sessionId,
			hostParticipantId: quiz.hostId,
			guestId: HOSTED.guestId,
			targetParticipantId: daanId,
		});
		const daan = await as(t, OTHER_USER).query(api.profile.overview, {});
		expect(daan?.stats).toMatchObject({ gamesPlayed: 1, wins: 1 });
		const results = await t.query(api.profile.results, {
			sessionId: quiz.sessionId,
		});
		expect(results?.map(({ name, won }) => [name, won])).toEqual([
			["Daan", true],
		]);
	});

	it("counts a Signal Words team player whose row kept a watcher's role", async () => {
		const t = setup();
		const signal = await as(t).mutation(api.signalWords.create, HOSTED);
		const joined = await as(t, OTHER_USER).mutation(api.sessions.joinByCode, {
			joinCode: signal.joinCode ?? "",
			displayName: "Daan",
		});
		const daanId = joined.participantId as ParticipantId;
		await t.run(async (ctx) => {
			await ctx.db.patch(signal.participantId, { seat: "red-clue" });
			await ctx.db.patch(daanId, { role: "watcher", seat: "red" });
			await ctx.db.patch(signal.sessionId, {
				status: "completed",
				endedAt: 1,
				winnerParticipantIds: [signal.participantId, daanId],
			});
		});
		const daan = await as(t, OTHER_USER).query(api.profile.overview, {});
		expect(daan?.stats).toMatchObject({ gamesPlayed: 1, wins: 1 });
		const results = await t.query(api.profile.results, {
			sessionId: signal.sessionId,
		});
		expect(results?.map((player) => player.name)).toEqual(["Host", "Daan"]);
	});

	it("leaves a player the host removed off the others' results", async () => {
		const t = setup();
		const {
			sessionId,
			participantId: hostId,
			joinCode,
		} = await as(t).mutation(api.hitster.create, {
			...HOSTED,
			mode: "original",
			packId: "normal",
			targetCards: 5,
			turnTimerSeconds: 30,
			playbackMode: "hostDevice",
		});
		for (const [subject, displayName] of [
			[OTHER_USER, "Daan"],
			["user_kicked", "Sam"],
		]) {
			await as(t, subject).mutation(api.sessions.joinByCode, {
				joinCode: joinCode ?? "",
				displayName,
			});
		}
		await t.mutation(api.hitster.start, { sessionId, participantId: hostId });
		await t.run(async (ctx) => {
			const kicked = (
				await ctx.db
					.query("sessionParticipants")
					.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
					.collect()
			).find((row) => row.userId === "user_kicked");
			if (!kicked) throw new Error("no kicked row");
			await ctx.db.patch(kicked._id, { kickedAt: 1 });
			await ctx.db.patch(sessionId, {
				status: "completed",
				endedAt: 1,
				winnerParticipantIds: [hostId],
			});
		});
		const results = await t.query(api.profile.results, { sessionId });
		expect(results?.map((player) => [player.name, player.won])).toEqual([
			["Host", true],
			["Daan", false],
		]);
		const daan = await as(t, OTHER_USER).query(api.profile.overview, {});
		expect(daan?.recent[0]).toMatchObject({ result: "lost", otherPlayers: 1 });
	});

	it("leaves out watched games and games the host removed you from", async () => {
		const t = setup();
		const { hostId, sessionId } = await hostSession(t, "chess", "solo");
		await t.run(async (ctx) => {
			await ctx.db.patch(hostId, { role: "watcher" });
			await ctx.db.patch(sessionId, { status: "completed" });
		});
		const kicked = await hostSession(t, "hitster", "room");
		await t.run(async (ctx) => {
			await ctx.db.patch(kicked.hostId, { kickedAt: 1 });
			await ctx.db.patch(kicked.sessionId, { status: "completed" });
		});
		const overview = await as(t).query(api.profile.overview, {});
		expect(overview?.stats.gamesPlayed).toBe(0);
		expect(overview?.recent).toEqual([]);
	});
});

describe("profile.claimGuest", () => {
	it("refuses another account and a guessable guest id", async () => {
		const t = setup();
		await expectCode(
			as(t).mutation(api.profile.claimGuest, {
				expectedSubject: OTHER_USER,
				guestId: GUEST,
				cursor: null,
			}),
			"accountChanged",
		);
		await expectCode(
			as(t).mutation(api.profile.claimGuest, {
				expectedSubject: HOST_USER,
				guestId: "guest_one",
				cursor: null,
			}),
			"guestIdInvalid",
		);
		await expectCode(
			t.mutation(api.profile.claimGuest, {
				expectedSubject: HOST_USER,
				guestId: GUEST,
				cursor: null,
			}),
			"signInRequired",
		);
	});

	it("keeps a guest's 5 finished games and 2 Sudoku saves in the account", async () => {
		const t = setup();
		const games = [
			await guestGame(t, "backgammon", "won"),
			await guestGame(t, "hitster", "lost"),
			await guestGame(t, "beat-the-clock", "won"),
			await guestGame(t, "card-games", "lost"),
			await guestGame(t, "dice-games", "won"),
		];
		const saves = [
			await guestGame(t, "sudoku", "open"),
			await guestGame(t, "sudoku", "open"),
		];
		for (const save of saves) await sudokuBoard(t, save.sessionId);
		await t.mutation(api.profile.save, {
			avatar: "owl",
			hue: "amber",
			guestId: GUEST,
		});

		expect(await claimAll(t)).toBe(7);

		const seats = await as(t).query(api.sessions.listParticipation, {});
		expect(seats.map((row) => row.session._id).sort()).toEqual(
			[...games, ...saves].map((game) => game.sessionId).sort(),
		);
		const overview = await as(t).query(api.profile.overview, {});
		expect(overview?.stats).toMatchObject({ gamesPlayed: 5, wins: 3 });
		expect(await as(t).query(api.profile.get, {})).toEqual({
			avatar: "owl",
			hue: "amber",
			userId: HOST_USER,
		});
		// The account owns the boards now: its own save goes through.
		const session = await getDoc(t, saves[0].sessionId);
		expect(session?.hostUserId).toBe(HOST_USER);
		const seat = await getDoc(t, saves[0].participantId);
		expect(seat).toMatchObject({ userId: HOST_USER });
		expect(seat).not.toHaveProperty("guestId");
		// Nothing left of the guest; a second claim changes nothing.
		expect(await t.query(api.profile.get, { guestId: GUEST })).toEqual({
			avatar: null,
			hue: null,
			userId: null,
		});
		expect(await claimAll(t)).toBe(0);
	});

	it("keeps the account's own avatar and skips games it already sits in", async () => {
		const t = setup();
		await saveAvatar(t, "fox", "pink");
		await t.mutation(api.profile.save, {
			avatar: "owl",
			hue: "amber",
			guestId: GUEST,
		});
		const room = await hostSession(t, "hitster", "room");
		const guestSeat = await t.mutation(api.sessions.joinByCode, {
			joinCode: room.joinCode ?? "",
			displayName: "Noor",
			guestId: GUEST,
		});
		expect(await claimAll(t)).toBe(0);
		expect(
			await getDoc(t, guestSeat.participantId as ParticipantId),
		).toMatchObject({
			guestId: GUEST,
		});
		expect(await as(t).query(api.profile.get, {})).toEqual({
			avatar: "fox",
			hue: "pink",
			userId: HOST_USER,
		});
	});

	it("leaves an unfinished daily Sudoku board to the daily's own transfer", async () => {
		vi.setSystemTime(Date.parse("2026-12-08T12:00:00Z"));
		const t = setup();
		const date = utcDailyDate(Date.now());
		const givens = dailyPuzzle(date)?.givens ?? "";
		expect(givens).not.toBe("");
		const daily = await guestGame(t, "sudoku", "open");
		await sudokuBoard(t, daily.sessionId, { givens, guestDaily: date });
		// A replay of the same daily is an ordinary puzzle: it moves.
		const replay = await guestGame(t, "sudoku", "open");
		await sudokuBoard(t, replay.sessionId, { givens });
		expect(await claimAll(t)).toBe(1);
		expect(await getDoc(t, daily.participantId)).toMatchObject({
			guestId: GUEST,
		});
		expect(await getDoc(t, replay.participantId)).toMatchObject({
			userId: HOST_USER,
		});

		// The transfer gives the account its board of that date; a claim after
		// the archive has passed still leaves the guest's copy behind.
		await as(t).mutation(api.sudokuDaily.start, {
			expectedSubject: HOST_USER,
			date,
			title: "Daily",
			displayName: "Eric",
		});
		vi.setSystemTime(Date.parse("2027-01-12T12:00:00Z"));
		expect(await claimAll(t)).toBe(0);
		expect(await getDoc(t, daily.participantId)).toMatchObject({
			guestId: GUEST,
		});
	});

	it("moves a guest's daily board nothing can transfer any more", async () => {
		vi.setSystemTime(Date.parse("2026-12-08T12:00:00Z"));
		const t = setup();
		const date = utcDailyDate(Date.now());
		const daily = await guestGame(t, "sudoku", "open");
		await sudokuBoard(t, daily.sessionId, {
			givens: dailyPuzzle(date)?.givens ?? "",
			guestDaily: date,
		});
		vi.setSystemTime(Date.parse("2027-01-12T12:00:00Z"));
		expect(await claimAll(t)).toBe(1);
		expect(await getDoc(t, daily.participantId)).toMatchObject({
			userId: HOST_USER,
		});
	});

	it("leaves a daily board the browser holds, though older than its mark", async () => {
		vi.setSystemTime(Date.parse("2026-12-08T12:00:00Z"));
		const t = setup();
		const date = utcDailyDate(Date.now());
		const board = await guestGame(t, "sudoku", "open");
		await sudokuBoard(t, board.sessionId, {
			givens: dailyPuzzle(date)?.givens ?? "",
		});
		// Signed in before the Sudoku page moved it: the claim comes first.
		const page = await as(t).mutation(api.profile.claimGuest, {
			expectedSubject: HOST_USER,
			guestId: GUEST,
			cursor: null,
			dailies: [
				{ sessionId: board.sessionId, date },
				{ sessionId: "not-an-id", date },
			],
		});
		expect(page).toMatchObject({ claimed: 0, done: true });
		await as(t).mutation(api.sudokuDaily.start, {
			expectedSubject: HOST_USER,
			date,
			title: "Daily",
			displayName: "Eric",
		});
		vi.setSystemTime(Date.parse("2027-01-12T12:00:00Z"));
		expect(await claimAll(t)).toBe(0);
		expect(await getDoc(t, board.participantId)).toMatchObject({
			guestId: GUEST,
		});
	});

	it("moves a replay of a daily the account already holds", async () => {
		vi.setSystemTime(Date.parse("2026-12-08T12:00:00Z"));
		const t = setup();
		const date = utcDailyDate(Date.now());
		await as(t).mutation(api.sudokuDaily.start, {
			expectedSubject: HOST_USER,
			date,
			title: "Daily",
			displayName: "Eric",
		});
		const replay = await guestGame(t, "sudoku", "open");
		await sudokuBoard(t, replay.sessionId, {
			givens: dailyPuzzle(date)?.givens ?? "",
		});
		expect(await claimAll(t)).toBe(1);
		expect(await getDoc(t, replay.participantId)).toMatchObject({
			userId: HOST_USER,
		});
	});

	it("refuses a guest daily whose date does not hold its givens", async () => {
		vi.setSystemTime(Date.parse("2026-12-08T12:00:00Z"));
		const t = setup();
		const date = utcDailyDate(Date.now());
		const givens = dailyPuzzle(date)?.givens ?? "";
		const args = {
			title: "Daily",
			displayName: "Noor",
			guestId: GUEST,
			source: "generated" as const,
			difficulty: "medium" as const,
			givens,
		};
		await expectCode(
			t.mutation(api.sudoku.create, {
				...args,
				guestDaily: addDays(date, -1),
			}),
			"invalidPuzzleData",
		);
		const created = await t.mutation(api.sudoku.create, {
			...args,
			guestDaily: date,
		});
		const state = await t.run((ctx) =>
			ctx.db
				.query("sudokuStates")
				.withIndex("by_session", (q) => q.eq("sessionId", created.sessionId))
				.unique(),
		);
		expect(state?.guestDaily).toBe(date);
	});

	it("gives a claimed open seat the winning avatar, however old", async () => {
		const t = setup();
		await t.mutation(api.profile.save, {
			avatar: "owl",
			hue: "amber",
			guestId: GUEST,
		});
		const open = await guestGame(t, "chess", "open");
		for (let game = 0; game < 55; game += 1) {
			await guestGame(t, "chess", "lost");
		}
		await saveAvatar(t, "fox", "pink");
		await claimAll(t);
		expect(await getDoc(t, open.participantId)).toMatchObject({
			userId: HOST_USER,
			avatar: "fox",
			hue: "pink",
		});
	});

	it("shows the avatar that won on every open seat, the claimed ones too", async () => {
		const t = setup();
		await t.mutation(api.profile.save, {
			avatar: "owl",
			hue: "amber",
			guestId: GUEST,
		});
		const guest = await guestGame(t, "chess", "open");
		await saveAvatar(t, "fox", "pink");
		await claimAll(t);
		expect(await getDoc(t, guest.participantId)).toMatchObject({
			avatar: "fox",
			hue: "pink",
		});

		// Without an avatar of its own, the account takes the guest's everywhere.
		const t2 = setup();
		const mine = await hostSession(t2, "hitster", "room");
		await t2.mutation(api.profile.save, {
			avatar: "owl",
			hue: "amber",
			guestId: GUEST,
		});
		await claimAll(t2);
		expect(await getDoc(t2, mine.hostId as ParticipantId)).toMatchObject({
			avatar: "owl",
			hue: "amber",
		});
	});

	it("makes the account host of a game hosting was handed to the guest in", async () => {
		const t = setup();
		const room = await hostSession(t, "live-quiz", "room");
		const guestSeat = await t.mutation(api.sessions.joinByCode, {
			joinCode: room.joinCode ?? "",
			displayName: "Noor",
			guestId: GUEST,
		});
		await t.run((ctx) =>
			ctx.db.patch(room.sessionId, {
				hostParticipantId: guestSeat.participantId as ParticipantId,
			}),
		);
		await claimAll(t, OTHER_USER);
		expect(await getDoc(t, room.sessionId)).toMatchObject({
			hostUserId: OTHER_USER,
		});
	});

	it("leaves an old seat holding the account and a guest id to the account", async () => {
		const t = setup();
		const room = await hostSession(t, "hitster", "room");
		await saveAvatar(t, "fox", "pink");
		await t.run((ctx) =>
			ctx.db.patch(room.hostId as ParticipantId, { guestId: GUEST }),
		);
		await t.mutation(api.profile.save, {
			avatar: "owl",
			hue: "amber",
			guestId: GUEST,
		});
		expect(await getDoc(t, room.hostId as ParticipantId)).toMatchObject({
			avatar: "fox",
			hue: "pink",
		});
	});

	it("refuses a cursor longer than any page cursor", async () => {
		const t = setup();
		await expectCode(
			as(t).mutation(api.profile.claimGuest, {
				expectedSubject: HOST_USER,
				guestId: GUEST,
				cursor: "x".repeat(5000),
			}),
			"guestClaimCursorInvalid",
		);
	});

	it("pages through a long guest history", async () => {
		const t = setup();
		for (let i = 0; i < 105; i += 1) await guestGame(t, "chess", "lost");
		expect(await claimAll(t)).toBe(105);
	});
});

describe("account data", () => {
	it("exports and deletes the account's profile and seat avatars", async () => {
		const t = setup();
		await saveAvatar(t, "fox", "pink");
		await hostSession(t, "chess", "solo");
		await t.mutation(api.profile.save, {
			avatar: "owl",
			hue: "amber",
			guestId: GUEST,
		});
		const user = as(t);
		const exported = await collectAccountExport((cursor) =>
			user.query(api.account.exportMyData, { cursor }),
		);
		expect(exported.playerProfiles).toEqual([
			{ avatar: "fox", hue: "pink", updatedAt: expect.any(Number) },
		]);
		expect(exported.sessionParticipants).toEqual([
			expect.objectContaining({ avatar: "fox", hue: "pink" }),
		]);
		let done = false;
		while (!done) {
			({ done } = await user.mutation(api.account.deleteMyData, {
				expectedSubject: HOST_USER,
			}));
		}
		const left = await t.run((ctx) => ctx.db.query("playerProfiles").collect());
		// Only the guest's, which no account owns.
		expect(left.map((row) => row.guestId)).toEqual([GUEST]);
	});

	it("clears the avatar of a seat it anonymises", async () => {
		const t = setup();
		await saveAvatar(t, "fox", "pink");
		const room = await hostSession(t, "hitster", "room");
		await as(t, OTHER_USER).mutation(api.sessions.joinByCode, {
			joinCode: room.joinCode ?? "",
			displayName: "Daan",
		});
		// Past the window in which an open game blocks deletion.
		advance(31 * 60_000);
		let done = false;
		while (!done) {
			({ done } = await as(t).mutation(api.account.deleteMyData, {
				expectedSubject: HOST_USER,
			}));
		}
		const seat = await getDoc(t, room.hostId);
		expect(seat).not.toHaveProperty("avatar");
		expect(seat).not.toHaveProperty("hue");
	});
});
