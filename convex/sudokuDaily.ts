/**
 * The daily Sudoku of a signed-in player: start it, read the last 30 days and
 * the streaks, and take over a guest's days at sign-in. The board itself is
 * an ordinary Sudoku session (`sudoku.ts`), whose `complete` records the
 * solve. Rules and contract: docs/contracts/sudoku-daily.md.
 */
import { playedSeconds } from "@arcadeclub/core/elapsed";
import {
	addDays,
	currentStreak,
	DAILY_ARCHIVE_DAYS,
	dailyPuzzle,
	futureDailies,
	isCount,
	isDailyOffered,
	lastStockedDate,
	MAX_GUEST_DAYS,
	takesSolve,
	utcDailyDate,
} from "@arcadeclub/core/sudoku-daily";
import { v } from "convex/values";
import { internalAction, mutation, query } from "./_generated/server";
import { postSentryEvent, SENTRY_APP, sentryEventId } from "./jobFailures";
import { getOptionalUserId, requireExpectedUserId } from "./lib/auth";
import { gameError } from "./lib/errors";
import { findGameState } from "./lib/gameSession";
import {
	createdSession,
	createdSessionValidator,
	hostGame,
} from "./lib/hostedSession";
import { dailyRow, restreak, storeSolve } from "./lib/sudokuDaily";
import { insertPuzzle } from "./sudoku";

/**
 * Opens the caller's daily of `date`: the session they already play it in, on
 * any device, or a new one, so calling it twice is safe. `createdAt` is the
 * version of the empty board it started with: a device that brings its own
 * board names it as `baseUpdatedAt` (`sudoku.saveProgress`), and is refused
 * once another device has played. `expectedSubject` is the account the client
 * opens it for.
 */
export const start = mutation({
	args: {
		expectedSubject: v.string(),
		date: v.string(),
		title: v.string(),
		displayName: v.string(),
	},
	returns: createdSessionValidator.extend({ createdAt: v.number() }),
	handler: async (ctx, { expectedSubject, date, title, displayName }) => {
		const userId = await requireExpectedUserId(ctx, expectedSubject);
		const now = Date.now();
		const puzzle = dailyPuzzle(date);
		if (!puzzle || !isDailyOffered(date, utcDailyDate(now))) {
			throw gameError("dailyNotAvailable");
		}
		const row = await dailyRow(ctx, userId, date);
		const session = row?.sessionId ? await ctx.db.get(row.sessionId) : null;
		if (session?.hostParticipantId) {
			const state = await findGameState(ctx, "sudoku", session._id);
			if (state) {
				return {
					...createdSession({
						session,
						participantId: session.hostParticipantId,
					}),
					createdAt: state.createdAt,
				};
			}
		}
		const hosted = await hostGame(ctx, "sudoku", { title, displayName });
		const { updatedAt } = await insertPuzzle(ctx, hosted.session, {
			source: "generated",
			difficulty: puzzle.difficulty,
			givens: puzzle.givens,
		});
		const sessionId = hosted.session._id;
		if (row) {
			await ctx.db.patch(row._id, { sessionId, updatedAt: now });
		} else {
			await ctx.db.insert("sudokuDailyResults", {
				userId,
				date,
				sessionId,
				startedAt: now,
				counted: false,
				updatedAt: now,
			});
		}
		return { ...createdSession(hosted), createdAt: updatedAt };
	},
});

const historyValidator = v.object({
	days: v.array(
		v.object({
			date: v.string(),
			solvedAt: v.optional(v.number()),
			seconds: v.optional(v.number()),
			mistakes: v.optional(v.number()),
			hints: v.optional(v.number()),
			counted: v.boolean(),
			streak: v.optional(v.number()),
			/** The unfinished board of an unsolved day. */
			playing: v.optional(
				v.object({ sessionId: v.id("gameSessions"), seconds: v.number() }),
			),
		}),
	),
	current: v.number(),
	best: v.number(),
	bestBefore: v.number(),
});

/**
 * The caller's archive and streaks as `today`, their local date, sees them
 * (`DailyHistory` in core). Null for a guest, whose days are on the device,
 * and for a date the server does not offer: a device whose clock is wrong.
 */
export const history = query({
	args: { today: v.string() },
	returns: v.union(v.null(), historyValidator),
	handler: async (ctx, { today }) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId || !isDailyOffered(today, utcDailyDate(Date.now()))) {
			return null;
		}
		const rows = await ctx.db
			.query("sudokuDailyResults")
			.withIndex("by_user_date", (q) =>
				q
					.eq("userId", userId)
					.gte("date", addDays(today, 1 - DAILY_ARCHIVE_DAYS))
					.lte("date", today),
			)
			.collect();
		// Two rows are enough to leave today's own out of `bestBefore`.
		const longest = await ctx.db
			.query("sudokuDailyResults")
			.withIndex("by_user_streak", (q) => q.eq("userId", userId))
			.order("desc")
			.take(2);
		const days = await Promise.all(
			rows.map(async (row) => {
				const { date, solvedAt, seconds, mistakes, hints, counted, streak } =
					row;
				const state =
					row.sessionId && solvedAt === undefined
						? await findGameState(ctx, "sudoku", row.sessionId)
						: null;
				return {
					...{ date, solvedAt, seconds, mistakes, hints, counted, streak },
					playing: state
						? {
								sessionId: state.sessionId,
								seconds: playedSeconds(state, Date.now()),
							}
						: undefined,
				};
			}),
		);
		return {
			days,
			current: currentStreak(days, today),
			best: longest[0]?.streak ?? 0,
			bestBefore: longest.find((row) => row.date !== today)?.streak ?? 0,
		};
	},
});

/**
 * Adds the days a guest solved on this device to the account they signed in
 * with. The account's own first solve stands, unless it did not count and the
 * guest's did. A run of dates in either set stays a run, so neither streak
 * gets shorter. Safe to send twice. A day the stock does not hold or that is
 * still to come is skipped, so one bad entry cannot keep the rest out.
 * `expectedSubject` is the account they signed in with.
 */
export const mergeGuestDays = mutation({
	args: {
		expectedSubject: v.string(),
		days: v.array(
			v.object({
				date: v.string(),
				solvedAt: v.number(),
				seconds: v.number(),
				mistakes: v.number(),
				hints: v.number(),
				counted: v.boolean(),
			}),
		),
	},
	returns: v.object({ merged: v.number() }),
	handler: async (ctx, { expectedSubject, days }) => {
		const userId = await requireExpectedUserId(ctx, expectedSubject);
		if (days.length > MAX_GUEST_DAYS) {
			throw gameError("invalidPuzzleData");
		}
		const now = Date.now();
		const latest = addDays(utcDailyDate(now), 1);
		const merged: string[] = [];
		for (const day of days) {
			const { date, solvedAt, seconds, mistakes, hints } = day;
			if (
				!dailyPuzzle(date) ||
				date > latest ||
				![solvedAt, seconds, mistakes, hints].every(isCount)
			) {
				continue;
			}
			const row = await dailyRow(ctx, userId, date);
			if (!takesSolve(row, day)) continue;
			// A solve the server checked keeps its time for friends' times.
			const checkedSeconds =
				row?.mergedAt === undefined ? row?.seconds : row.checkedSeconds;
			await storeSolve(
				ctx,
				userId,
				row,
				{ ...day, mergedAt: now, checkedSeconds },
				now,
			);
			merged.push(date);
		}
		merged.sort();
		const last = merged.at(-1);
		if (last !== undefined) await restreak(ctx, userId, merged[0], last);
		return { merged: merged.length };
	},
});

/** Below this many dailies to come, `checkStock` alerts. */
const LOW_STOCK = 90;

/**
 * Warns in Sentry while the deployed stock holds fewer than 90 dailies to
 * come; `pnpm sudoku:dailies` and a deploy refill it. Returns how many are
 * left. One event a day: a run repeated the same day is the same event.
 */
export const checkStock = internalAction({
	args: {},
	returns: v.number(),
	handler: async () => {
		const today = utcDailyDate(Date.now());
		const left = futureDailies(today);
		const dsn = process.env.SENTRY_DSN;
		if (left >= LOW_STOCK || !dsn) return left;
		const status = await postSentryEvent(dsn, {
			event_id: await sentryEventId(`sudoku-daily-stock:${today}`),
			timestamp: Date.now() / 1000,
			platform: "javascript",
			level: left === 0 ? "error" : "warning",
			logger: "convex.sudokuDaily",
			environment: process.env.SENTRY_ENVIRONMENT || "production",
			fingerprint: ["sudoku-daily-stock"],
			tags: { app: SENTRY_APP, func: "sudokuDaily:checkStock" },
			message: `Daily Sudoku stock is low: ${left} dailies left, through ${lastStockedDate()}. Run pnpm sudoku:dailies and merge it.`,
		});
		// A failed job is reported by `jobFailures`, so the alert is not lost.
		if (status !== 0) throw new Error("Sentry refused the stock alert.");
		return left;
	},
});
