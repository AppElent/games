import {
	addDays,
	DAILY_ARCHIVE_DAYS,
	type DailySolve,
	dailyPuzzle,
	dailySolution,
	lastStockedDate,
	MAX_GUEST_DAYS,
} from "@arcadeclub/core/sudoku-daily";
import { DAILY_STOCK_FROM } from "@arcadeclub/core/sudoku-daily-stock";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import {
	expectCode,
	freezeClock,
	HOST_USER,
	type SessionId,
	setup,
	type T,
} from "./test.helpers";

freezeClock();

const TODAY = "2026-12-08";
const YESTERDAY = addDays(TODAY, -1);

/** Noon UTC on `date`. */
function goTo(date: string) {
	vi.setSystemTime(Date.parse(`${date}T12:00:00Z`));
}

beforeEach(() => goTo(TODAY));

const player = (t: T, subject = HOST_USER) => t.withIdentity({ subject });

function start(t: T, date: string, subject = HOST_USER) {
	return player(t, subject).mutation(api.sudokuDaily.start, {
		expectedSubject: subject,
		date,
		title: "Daily",
		displayName: "Player",
	});
}

function solutionOf(date: string) {
	const puzzle = dailyPuzzle(date);
	const solution = puzzle && dailySolution(puzzle.givens);
	if (!solution) throw new Error(`No daily on ${date}`);
	return solution.join("");
}

function save(
	t: T,
	sessionId: SessionId,
	overrides: Partial<{
		mistakes: number;
		hints: number;
		digits: string;
		baseUpdatedAt: number;
	}> = {},
) {
	const none = new Array<number>(81).fill(0);
	return player(t).mutation(api.sudoku.saveProgress, {
		sessionId,
		digits: "0".repeat(81),
		cornerNotes: none,
		centerNotes: none,
		colors: none,
		elapsedSeconds: 60,
		...overrides,
	});
}

function complete(
	t: T,
	sessionId: SessionId,
	date: string,
	solvedOn: string | undefined = date,
	elapsedSeconds = 401,
) {
	return player(t).mutation(api.sudoku.complete, {
		sessionId,
		digits: solutionOf(date),
		elapsedSeconds,
		solvedOn,
	});
}

/** Plays the daily of `date` from start to solve, on `solvedOn`. */
async function solve(t: T, date: string, solvedOn = date) {
	const { sessionId } = await start(t, date);
	await complete(t, sessionId, date, solvedOn);
	return sessionId;
}

async function history(t: T, today = TODAY, subject = HOST_USER) {
	const result = await player(t, subject).query(api.sudokuDaily.history, {
		today,
	});
	if (!result) throw new Error("Expected a history");
	return result;
}

function rows(t: T) {
	return t.run((ctx) => ctx.db.query("sudokuDailyResults").collect());
}

async function streaks(t: T) {
	return Object.fromEntries(
		(await rows(t)).map((row) => [row.date, row.streak]),
	);
}

function guestDay(date: string, overrides: Partial<DailySolve> = {}) {
	return {
		date,
		solvedAt: Date.parse(`${date}T20:00:00Z`),
		seconds: 300,
		mistakes: 1,
		hints: 0,
		counted: true,
		...overrides,
	};
}

function merge(t: T, days: DailySolve[], subject = HOST_USER) {
	return player(t, subject).mutation(api.sudokuDaily.mergeGuestDays, {
		expectedSubject: subject,
		days,
	});
}

describe("start", () => {
	it("opens the stock's puzzle of the date as an ordinary session", async () => {
		const t = setup();
		const started = await start(t, TODAY);

		const bundle = await player(t).query(api.sudoku.getBundle, {
			sessionId: started.sessionId,
		});
		expect(bundle).toMatchObject({
			session: { title: "Daily" },
			daily: TODAY,
			state: {
				source: "generated",
				difficulty: "medium",
				givens: dailyPuzzle(TODAY)?.givens,
				status: "active",
				updatedAt: started.createdAt,
			},
		});
		expect(await rows(t)).toEqual([
			expect.objectContaining({
				userId: HOST_USER,
				date: TODAY,
				sessionId: started.sessionId,
				counted: false,
			}),
		]);
	});

	it("returns the session in play, and refuses a board brought to its first version", async () => {
		const t = setup();
		const first = await start(t, TODAY);
		const blank = dailyPuzzle(TODAY)?.givens.indexOf("0") ?? 0;
		const withDigit = (placed: string) =>
			"0"
				.repeat(81)
				.replace(/./g, (digit, cell) => (cell === blank ? placed : digit));
		await save(t, first.sessionId, { digits: withDigit("1") });
		const again = await start(t, TODAY);

		expect(again).toEqual(first);
		expect(
			await save(t, again.sessionId, {
				digits: withDigit("2"),
				baseUpdatedAt: again.createdAt,
			}),
		).toMatchObject({ saved: false });
		expect(await rows(t)).toHaveLength(1);
	});

	it("gives every player a session of their own", async () => {
		const t = setup();
		const mine = await start(t, TODAY);
		const theirs = await start(t, TODAY, "user_other");

		expect(theirs.sessionId).not.toBe(mine.sessionId);
	});

	it("links a new session when the old one is gone, and keeps the solve", async () => {
		const t = setup();
		const sessionId = await solve(t, TODAY);
		await t.run((ctx) => ctx.db.delete(sessionId));

		const again = await start(t, TODAY);

		expect(again.sessionId).not.toBe(sessionId);
		expect(await rows(t)).toEqual([
			expect.objectContaining({
				sessionId: again.sessionId,
				seconds: 401,
				counted: true,
				streak: 1,
			}),
		]);
	});

	it("offers tomorrow in UTC, for the time zones already there, and 30 days back", async () => {
		const t = setup();
		goTo("2026-12-31");
		await expect(start(t, "2027-01-01")).resolves.toBeDefined();
		await expect(
			start(t, addDays("2026-12-31", 1 - DAILY_ARCHIVE_DAYS)),
		).resolves.toBeDefined();
		await expectCode(start(t, "2027-01-02"), "dailyNotAvailable");
		await expectCode(
			start(t, addDays("2026-12-31", -1 - DAILY_ARCHIVE_DAYS)),
			"dailyNotAvailable",
		);
	});

	it("refuses a date outside the stock, a malformed one and a signed-out caller", async () => {
		const t = setup();
		goTo(DAILY_STOCK_FROM);
		await expectCode(
			start(t, addDays(DAILY_STOCK_FROM, -1)),
			"dailyNotAvailable",
		);
		await expectCode(start(t, "2026-11-1"), "dailyNotAvailable");
		await expectCode(
			t.mutation(api.sudokuDaily.start, {
				expectedSubject: HOST_USER,
				date: DAILY_STOCK_FROM,
				title: "Daily",
				displayName: "Player",
			}),
			"signInRequired",
		);
		expect(await rows(t)).toEqual([]);
	});
});

describe("solving", () => {
	const onDay = { expectedSubject: HOST_USER, mistakes: 2, hints: 1 };

	it("replaces an archive result once and repairs the following streak", async () => {
		const t = setup();
		const sessionId = await solve(t, YESTERDAY, TODAY);
		await solve(t, TODAY);
		const original = await rows(t);
		await complete(t, sessionId, YESTERDAY, TODAY, 7);
		expect(await rows(t)).toEqual(original);
		expect(await save(t, sessionId, { mistakes: 2, hints: 1 })).toMatchObject({
			saved: false,
		});
		const send = () =>
			player(t).mutation(api.sudoku.complete, {
				sessionId,
				digits: solutionOf(YESTERDAY),
				solvedOn: YESTERDAY,
				elapsedSeconds: 243,
				onDay,
			});
		await send();
		expect(await history(t)).toMatchObject({
			current: 2,
			best: 2,
			days: [
				{
					date: YESTERDAY,
					counted: true,
					seconds: 243,
					mistakes: 2,
					hints: 1,
					streak: 1,
				},
				{ date: TODAY, streak: 2 },
			],
		});
		const repaired = await rows(t);
		goTo(addDays(TODAY, 1));
		await send();
		await complete(t, sessionId, YESTERDAY, TODAY, 9);
		expect(await rows(t)).toEqual(repaired);
	});

	it.each([30, 35])(
		"credits an ordinary upload %i days late even if the phone crossed midnight first",
		async (age) => {
			const t = setup();
			const date = addDays(TODAY, -age);
			const puzzle = dailyPuzzle(date);
			if (!puzzle) throw new Error("Missing daily");
			const { sessionId } = await player(t).mutation(api.sudoku.create, {
				title: "Daily",
				displayName: "Player",
				source: "generated",
				difficulty: puzzle.difficulty,
				givens: puzzle.givens,
			});
			const args = {
				sessionId,
				digits: solutionOf(date),
				elapsedSeconds: 250,
				solvedOn: date,
			};
			await player(t).mutation(api.sudoku.complete, args);
			expect(await rows(t)).toEqual([]);
			await player(t).mutation(api.sudoku.complete, {
				...args,
				onDay,
				solvedOn: addDays(date, -1),
			});
			expect(await rows(t)).toEqual([]);
			await expectCode(
				player(t).mutation(api.sudoku.complete, {
					...args,
					onDay: { ...onDay, expectedSubject: "other" },
				}),
				"accountChanged",
			);
			await player(t).mutation(api.sudoku.complete, { ...args, onDay });
			const results = await rows(t);
			expect(results).toMatchObject([
				{ date, seconds: 250, mistakes: 2, hints: 1, counted: true, streak: 1 },
			]);
			expect(results[0].mergedAt).toBeUndefined();
			await player(t).mutation(api.sudoku.complete, {
				...args,
				onDay,
				elapsedSeconds: 1,
			});
			expect(await rows(t)).toEqual(results);
			expect(await history(t)).toMatchObject({ current: 0, best: 1, days: [] });
			if (age > DAILY_ARCHIVE_DAYS)
				await expectCode(start(t, date), "dailyNotAvailable");
		},
	);

	it("records the solve with the board's counts and starts a streak", async () => {
		const t = setup();
		const { sessionId } = await start(t, TODAY);
		await save(t, sessionId, { mistakes: 2, hints: 1 });
		// A device that counted less never lowers the counts.
		await save(t, sessionId, { mistakes: 0, hints: 0 });
		await save(t, sessionId);
		await complete(t, sessionId, TODAY);

		expect(await history(t)).toMatchObject({
			days: [
				{
					date: TODAY,
					solvedAt: expect.any(Number),
					seconds: 401,
					mistakes: 2,
					hints: 1,
					counted: true,
					streak: 1,
				},
			],
			current: 1,
			best: 1,
			bestBefore: 0,
		});
	});

	it("adds one a day, and a missed day resets", async () => {
		const t = setup();
		for (const date of ["2026-12-03", "2026-12-04", "2026-12-06"]) {
			goTo(date);
			await solve(t, date);
		}
		expect(await streaks(t)).toEqual({
			"2026-12-03": 1,
			"2026-12-04": 2,
			"2026-12-06": 1,
		});
		// Still alive the day after the last solve, gone the day after that.
		goTo("2026-12-07");
		expect(await history(t, "2026-12-07")).toMatchObject({
			current: 1,
			best: 2,
		});
		goTo(TODAY);
		expect(await history(t)).toMatchObject({ current: 0, best: 2 });
	});

	it("goes by the player's date, not the server's", async () => {
		const t = setup();
		// 23:30 in New York is already the next day in UTC.
		vi.setSystemTime(Date.parse("2026-12-09T04:30:00Z"));
		await solve(t, TODAY, TODAY);
		expect(await history(t, TODAY)).toMatchObject({ current: 1 });
	});

	it("leaves the streak alone for an archive solve", async () => {
		const t = setup();
		goTo(YESTERDAY);
		await solve(t, YESTERDAY);
		goTo(TODAY);
		await solve(t, "2026-12-06", TODAY);

		const result = await history(t);
		expect(result).toMatchObject({ current: 1, best: 1 });
		expect(result.days[0]).toMatchObject({
			date: "2026-12-06",
			seconds: 401,
			counted: false,
		});
		expect(result.days[0].streak).toBeUndefined();
	});

	it("keeps the first solve when its session is completed again", async () => {
		const t = setup();
		const sessionId = await solve(t, TODAY);
		await complete(t, sessionId, TODAY, TODAY, 5);
		expect((await rows(t))[0]).toMatchObject({ seconds: 401, streak: 1 });
	});

	it("walks a late solve forward over the days after it", async () => {
		const t = setup();
		goTo("2026-12-05");
		await solve(t, "2026-12-05");
		goTo("2026-12-06");
		const late = await start(t, "2026-12-06");
		for (const date of ["2026-12-07", TODAY]) {
			goTo(date);
			await solve(t, date);
		}
		expect(await history(t)).toMatchObject({ current: 2 });

		// The phone solved it on the day, offline, and syncs only now.
		await complete(t, late.sessionId, "2026-12-06");

		expect(await streaks(t)).toEqual({
			"2026-12-05": 1,
			"2026-12-06": 2,
			"2026-12-07": 3,
			[TODAY]: 4,
		});
	});

	it("takes the server's date from a build that sends none", async () => {
		const t = setup();
		const { sessionId } = await start(t, TODAY);
		await player(t).mutation(api.sudoku.complete, {
			sessionId,
			digits: solutionOf(TODAY),
			elapsedSeconds: 10,
		});
		expect(await history(t)).toMatchObject({ current: 1 });
	});

	it("writes nothing for a puzzle that is not a daily", async () => {
		const t = setup();
		const { sessionId } = await player(t).mutation(api.sudoku.create, {
			title: "Puzzle",
			displayName: "Player",
			source: "generated",
			givens: dailyPuzzle(TODAY)?.givens ?? "",
		});
		await complete(t, sessionId, TODAY);
		expect(await rows(t)).toEqual([]);
	});
});

describe("history", () => {
	it("is null for a guest and for a date the server does not offer", async () => {
		const t = setup();
		expect(await t.query(api.sudokuDaily.history, { today: TODAY })).toBeNull();
		expect(
			await player(t).query(api.sudokuDaily.history, {
				today: addDays(TODAY, 2),
			}),
		).toBeNull();
	});

	it("keeps web play across a slower same-board save between heartbeats", async () => {
		const t = setup();
		const { sessionId, createdAt } = await start(t, TODAY);
		const web = player(t);
		vi.setSystemTime(Date.now() + 60_000);
		await web.mutation(api.sudoku.keepClock, { sessionId, elapsedSeconds: 60 });
		vi.setSystemTime(Date.now() + 40_000);
		await save(t, sessionId, { baseUpdatedAt: createdAt, hints: 1 });
		vi.setSystemTime(Date.now() + 20_000);
		await web.mutation(api.sudoku.keepClock, {
			sessionId,
			elapsedSeconds: 120,
		});
		expect((await history(t)).days[0].playing?.seconds).toBe(120);
	});

	it("keeps play up to a web pause delivered offline after another save", async () => {
		const t = setup();
		const { sessionId, createdAt } = await start(t, TODAY);
		vi.setSystemTime(Date.now() + 80_000);
		await save(t, sessionId, { baseUpdatedAt: createdAt, hints: 1 });
		vi.setSystemTime(Date.now() + 310_000);
		await player(t).mutation(api.sudoku.setPaused, {
			sessionId,
			paused: true,
			elapsedSeconds: 90,
		});
		expect((await history(t)).days[0].playing?.seconds).toBe(90);
	});

	it("keeps a running tab's time without restarting a board paused elsewhere", async () => {
		const t = setup();
		const { sessionId, createdAt } = await start(t, TODAY);
		vi.setSystemTime(Date.now() + 40_000);
		await player(t).mutation(api.sudoku.setPaused, { sessionId, paused: true });
		vi.setSystemTime(Date.now() + 20_000);
		for (const elapsedSeconds of [60, 45]) {
			await player(t).mutation(api.sudoku.keepClock, {
				sessionId,
				elapsedSeconds,
			});
		}
		const bundle = await player(t).query(api.sudoku.getBundle, { sessionId });
		expect(bundle?.state).toMatchObject({
			status: "paused",
			updatedAt: createdAt,
		});
		expect(bundle?.state.lastResumedAt).toBeUndefined();
		vi.setSystemTime(Date.now() + 3600_000);
		expect((await history(t)).days[0].playing?.seconds).toBe(60);
	});

	it("keeps a late heartbeat and excludes time away from the daily card and solve", async () => {
		const t = setup();
		const { sessionId } = await start(t, TODAY);
		vi.setSystemTime(Date.now() + 120_000);
		await player(t).mutation(api.sudoku.keepClock, { sessionId });
		vi.setSystemTime(Date.now() + 12_000);
		await player(t).mutation(api.sudoku.setPaused, { sessionId, paused: true });
		vi.setSystemTime(Date.now() + 3600_000);
		const [{ playing }] = (await history(t)).days;
		expect(playing).toEqual({ sessionId, seconds: 132 });
		if (!playing) throw new Error("Missing daily board");
		await player(t).mutation(api.sudoku.setPaused, {
			sessionId,
			paused: false,
		});
		await complete(t, sessionId, TODAY, TODAY, playing.seconds);
		expect((await rows(t))[0].seconds).toBe(132);
	});

	it("holds the last 30 days, the board in play and nobody else's", async () => {
		const t = setup();
		await merge(t, [guestDay("2026-11-09"), guestDay("2026-11-08")]);
		await merge(t, [guestDay(YESTERDAY)], "user_other");
		const { sessionId } = await start(t, TODAY);
		await save(t, sessionId);

		expect((await history(t)).days).toEqual([
			expect.objectContaining({ date: "2026-11-09", streak: 2 }),
			{ date: TODAY, counted: false, playing: { sessionId, seconds: 60 } },
		]);
	});

	it("tells a new best from one reached before today", async () => {
		const t = setup();
		await merge(t, [guestDay("2026-12-06"), guestDay(YESTERDAY)]);
		expect(await history(t)).toMatchObject({ best: 2, bestBefore: 2 });
		await solve(t, TODAY);
		expect(await history(t)).toMatchObject({ best: 3, bestBefore: 2 });
	});
});

describe("mergeGuestDays", () => {
	const threeDays = [addDays(TODAY, -2), YESTERDAY, TODAY].map((date) =>
		guestDay(date),
	);

	it("keeps a guest's 3-day streak in a new account", async () => {
		const t = setup();
		expect(await merge(t, threeDays)).toEqual({ merged: 3 });
		expect(await history(t)).toMatchObject({ current: 3, best: 3 });
		expect((await rows(t))[0]).toMatchObject({
			mergedAt: expect.any(Number),
			seconds: 300,
			mistakes: 1,
		});
	});

	it("keeps the guest's streak when the account's is shorter", async () => {
		const t = setup();
		goTo("2026-12-04");
		await solve(t, "2026-12-04");
		goTo(TODAY);
		await merge(t, threeDays);
		expect((await history(t)).current).toBeGreaterThanOrEqual(3);
	});

	it("keeps the account's streak when the guest's is shorter", async () => {
		const t = setup();
		await merge(
			t,
			[5, 4, 3, 2, 1, 0].map((days) => guestDay(addDays(TODAY, -days))),
		);
		await merge(t, [guestDay(TODAY)]);
		expect(await history(t)).toMatchObject({ current: 6, best: 6 });
	});

	it("joins two runs that the other side's days connect", async () => {
		const t = setup();
		for (const date of ["2026-12-05", YESTERDAY]) {
			goTo(date);
			await solve(t, date);
		}
		goTo(TODAY);
		await merge(t, [guestDay("2026-12-06"), guestDay(TODAY)]);
		expect(await streaks(t)).toEqual({
			"2026-12-05": 1,
			"2026-12-06": 2,
			[YESTERDAY]: 3,
			[TODAY]: 4,
		});
	});

	it("takes a solve over an unsolved day and one that did not count, and no other", async () => {
		const t = setup();
		await start(t, TODAY);
		await solve(t, YESTERDAY, TODAY);
		goTo("2026-12-06");
		await solve(t, "2026-12-06");
		goTo(TODAY);
		expect(
			await merge(t, [
				guestDay(TODAY),
				guestDay(YESTERDAY),
				guestDay("2026-12-06"),
			]),
		).toEqual({ merged: 2 });

		const { days, current } = await history(t);
		expect(days.map((day) => [day.date, day.seconds])).toEqual([
			["2026-12-06", 401],
			[YESTERDAY, 300],
			[TODAY, 300],
		]);
		expect(current).toBe(3);
		// The checked solve the guest's replaced keeps its time for friends.
		const yesterday = (await rows(t)).find((row) => row.date === YESTERDAY);
		expect(yesterday?.mergedAt).toBeDefined();
		expect(yesterday?.checkedSeconds).toBeTypeOf("number");
		expect(
			(await rows(t)).find((row) => row.date === TODAY)?.checkedSeconds,
		).toBeUndefined();
	});

	it("changes nothing when it is sent twice", async () => {
		const t = setup();
		await merge(t, threeDays);
		const before = await rows(t);
		expect(await merge(t, threeDays)).toEqual({ merged: 0 });
		expect(await rows(t)).toEqual(before);
	});

	it("skips days no one could have solved and keeps the rest", async () => {
		const t = setup();
		expect(
			await merge(t, [
				guestDay(addDays(TODAY, 2)),
				guestDay("1999-01-01"),
				guestDay(YESTERDAY, { seconds: -1 }),
				guestDay(TODAY),
			]),
		).toEqual({ merged: 1 });
		expect((await rows(t)).map((row) => row.date)).toEqual([TODAY]);
	});

	it("refuses more than 400 days and a signed-out caller", async () => {
		const t = setup();
		const many = Array.from({ length: MAX_GUEST_DAYS + 1 }, () =>
			guestDay(TODAY),
		);
		await expectCode(merge(t, many), "invalidPuzzleData");
		await expectCode(
			t.mutation(api.sudokuDaily.mergeGuestDays, {
				expectedSubject: HOST_USER,
				days: threeDays,
			}),
			"signInRequired",
		);
	});

	it("refuses a held send that arrives as another account", async () => {
		const t = setup();
		const other = player(t, "user_other");
		await expectCode(
			other.mutation(api.sudokuDaily.mergeGuestDays, {
				expectedSubject: HOST_USER,
				days: threeDays,
			}),
			"accountChanged",
		);
		await expectCode(
			other.mutation(api.sudokuDaily.start, {
				expectedSubject: HOST_USER,
				date: TODAY,
				title: "Daily",
				displayName: "Player",
			}),
			"accountChanged",
		);
		expect(await rows(t)).toEqual([]);
	});

	it("lets the account play a merged day again on a board of its own", async () => {
		const t = setup();
		await merge(t, [guestDay(TODAY)]);
		const { sessionId } = await start(t, TODAY);
		await complete(t, sessionId, TODAY);
		const [row] = await rows(t);
		expect(row).toMatchObject({ sessionId, seconds: 300, streak: 1 });
		// The guest's solve stays in the history; the checked one is kept
		// for friends' times.
		expect(row?.checkedSeconds).toBeTypeOf("number");
		expect(row?.mergedAt).toBeDefined();
	});
});

describe("checkStock", () => {
	function stubSentry(status = 200) {
		const sent: Record<string, unknown>[] = [];
		vi.stubGlobal(
			"fetch",
			vi.fn(async (_url: string, init: RequestInit) => {
				sent.push(JSON.parse(String(init.body).split("\n")[2]));
				return new Response("{}", { status });
			}),
		);
		return sent;
	}

	beforeEach(() => {
		vi.stubEnv("SENTRY_DSN", "https://publickey@o1.ingest.de.sentry.io/42");
	});
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.unstubAllGlobals();
	});

	it("is quiet while 90 dailies remain", async () => {
		const sent = stubSentry();
		goTo(addDays(lastStockedDate(), -90));
		expect(await setup().action(internal.sudokuDaily.checkStock, {})).toBe(90);
		expect(sent).toEqual([]);
	});

	it("alerts once a day below 90", async () => {
		const sent = stubSentry();
		const t = setup();
		goTo(addDays(lastStockedDate(), -89));
		expect(await t.action(internal.sudokuDaily.checkStock, {})).toBe(89);
		await t.action(internal.sudokuDaily.checkStock, {});

		expect(sent[0]).toMatchObject({
			level: "warning",
			fingerprint: ["sudoku-daily-stock"],
			message: expect.stringContaining("89 dailies left"),
		});
		expect(sent[1].event_id).toBe(sent[0].event_id);
		goTo(addDays(lastStockedDate(), -88));
		await t.action(internal.sudokuDaily.checkStock, {});
		expect(sent[2].event_id).not.toBe(sent[0].event_id);
	});

	it("is an error once the stock has run out", async () => {
		const sent = stubSentry();
		goTo(addDays(lastStockedDate(), 3));
		expect(await setup().action(internal.sudokuDaily.checkStock, {})).toBe(0);
		expect(sent[0]).toMatchObject({ level: "error" });
	});

	it("fails the job when Sentry refuses, and needs no DSN to count", async () => {
		stubSentry(500);
		goTo(lastStockedDate());
		await expect(
			setup().action(internal.sudokuDaily.checkStock, {}),
		).rejects.toThrow("Sentry refused");
		vi.stubEnv("SENTRY_DSN", "");
		expect(await setup().action(internal.sudokuDaily.checkStock, {})).toBe(0);
	});
});
