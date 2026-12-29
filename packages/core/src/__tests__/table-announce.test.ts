import { describe, expect, it, vi } from "vitest";
import {
	ANNOUNCE_SETTLE_MS,
	announcementText,
	createTableAnnouncer,
	queueNews,
	type Schedule,
} from "../table-announce";

/** A clock the test moves by hand. */
function manualClock() {
	let now = 0;
	let jobs: { at: number; run: () => void }[] = [];
	const schedule: Schedule = (run, ms) => {
		const job = { at: now + ms, run };
		jobs.push(job);
		return () => {
			jobs = jobs.filter((other) => other !== job);
		};
	};
	const advance = (ms: number) => {
		now += ms;
		const due = jobs.filter((job) => job.at <= now);
		jobs = jobs.filter((job) => job.at > now);
		for (const job of due) job.run();
	};
	return { schedule, advance };
}

describe("announcementText", () => {
	it("speaks the moves before the turn, each as a sentence", () => {
		expect(announcementText(["You scored 0 in Ones"], "Anna is rolling")).toBe(
			"You scored 0 in Ones. Anna is rolling.",
		);
		expect(
			announcementText(["You play the three of clubs."], "Your turn"),
		).toBe("You play the three of clubs. Your turn.");
	});

	it("leaves out a turn that did not change", () => {
		expect(announcementText(["Anna rolled 3, 3, 5"], null)).toBe(
			"Anna rolled 3, 3, 5.",
		);
	});
});

describe("queueNews", () => {
	it("keeps every move that lands before the table speaks", () => {
		expect(queueNews(["Anna rolled 1"], "Anna rolled 2")).toEqual([
			"Anna rolled 1",
			"Anna rolled 2",
		]);
	});

	it("replaces a line that the next one repeats and adds to", () => {
		expect(
			queueNews(["Anna plays the two."], "Anna plays the two. You take two."),
		).toEqual(["Anna plays the two. You take two."]);
	});

	it("keeps the same line twice: two identical rolls are two moves", () => {
		expect(queueNews(["Anna rolled 6, 6"], "Anna rolled 6, 6")).toEqual([
			"Anna rolled 6, 6",
			"Anna rolled 6, 6",
		]);
	});
});

describe("createTableAnnouncer", () => {
	it("stays quiet about what was on the table when it opened", () => {
		const speak = vi.fn();
		const clock = manualClock();
		const settle = () => clock.advance(ANNOUNCE_SETTLE_MS);
		const announcer = createTableAnnouncer(
			{ news: { seq: 3, text: "Anna rolled 6" }, turn: "Your turn" },
			speak,
			clock.schedule,
		);
		announcer.update({ seq: 3, text: "Anna rolled 6" }, "Your turn");
		settle();
		expect(speak).not.toHaveBeenCalled();
	});

	it("speaks the move before the turn, once the table settles", () => {
		const speak = vi.fn();
		const clock = manualClock();
		const announcer = createTableAnnouncer(
			{ news: null, turn: "Your turn" },
			speak,
			clock.schedule,
		);
		announcer.update(null, "Anna is rolling");
		announcer.update(
			{ seq: 1, text: "You scored 0 in Ones" },
			"Anna is rolling",
		);
		clock.advance(ANNOUNCE_SETTLE_MS - 1);
		expect(speak).not.toHaveBeenCalled();
		clock.advance(1);
		expect(speak).toHaveBeenCalledOnce();
		expect(speak).toHaveBeenCalledWith(
			"You scored 0 in Ones. Anna is rolling.",
		);
	});

	it("reads quick moves together and leaves out a turn that did not change", () => {
		const speak = vi.fn();
		const clock = manualClock();
		const settle = () => clock.advance(ANNOUNCE_SETTLE_MS);
		const announcer = createTableAnnouncer(
			{ news: null, turn: "Anna is rolling" },
			speak,
			clock.schedule,
		);
		announcer.update({ seq: 1, text: "Anna rolled 1" }, "Anna is rolling");
		announcer.update({ seq: 2, text: "Anna rolled 2" }, "Anna is rolling");
		settle();
		expect(speak).toHaveBeenCalledWith("Anna rolled 1. Anna rolled 2.");
	});

	it("says whose turn it is when two quick moves bring it back", () => {
		const speak = vi.fn();
		const clock = manualClock();
		const announcer = createTableAnnouncer(
			{ news: null, turn: "Your turn" },
			speak,
			clock.schedule,
		);
		announcer.update({ seq: 1, text: "You play the two." }, "Anna's turn");
		announcer.update({ seq: 2, text: "Anna plays the four." }, "Your turn");
		clock.advance(ANNOUNCE_SETTLE_MS);
		expect(speak).toHaveBeenCalledWith(
			"You play the two. Anna plays the four. Your turn.",
		);
	});

	it("speaks nothing after dispose", () => {
		const speak = vi.fn();
		const clock = manualClock();
		const settle = () => clock.advance(ANNOUNCE_SETTLE_MS);
		const announcer = createTableAnnouncer(
			{ news: null, turn: null },
			speak,
			clock.schedule,
		);
		announcer.update({ seq: 1, text: "Anna rolled 1" }, null);
		announcer.dispose();
		settle();
		expect(speak).not.toHaveBeenCalled();
	});
});
