import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
import { viaScheduler } from "./jobFailures";

const crons = cronJobs();

// A new cron runs its target through `jobFailures.runCron` with
// `viaScheduler(target, args)`, so a failed run is a failed scheduled job that
// the report below sends to Sentry (APP-1032).
crons.interval(
	"report failed jobs to Sentry",
	{ minutes: 60 },
	internal.jobFailures.report,
	{},
);

// Warns while the deployed daily Sudoku stock is running out (APP-1231).
crons.daily(
	"check the daily Sudoku stock",
	{ hourUTC: 6, minuteUTC: 0 },
	internal.jobFailures.runCron,
	viaScheduler(internal.sudokuDaily.checkStock, {}),
);

// Party-room reactions only matter for seconds; keep an hour (APP-1234).
crons.interval(
	"clean up old reactions",
	{ minutes: 60 },
	internal.jobFailures.runCron,
	viaScheduler(internal.reactions.cleanUp, {}),
);

// Closes guest rooms idle for six hours and forgets old ones (APP-1285).
crons.interval(
	"expire idle guest rooms",
	{ minutes: 60 },
	internal.jobFailures.runCron,
	viaScheduler(internal.guestRooms.expire, {}),
);

export default crons;
