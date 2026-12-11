#!/usr/bin/env node
/**
 * `pnpm sudoku:dailies [YYYY-MM-DD]` extends the daily Sudoku stock through
 * that date, by default a year from today. Dates already in the stock keep
 * their puzzle: players may have solved them.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const core = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../packages/core/src",
);
const stockFile = path.join(core, "sudoku-daily-stock.ts");
const load = async (name) => (await runnerImport(path.join(core, name))).module;

const { DAILY_STOCK } = await load("sudoku-daily-stock.ts");
const { addDays, isDailyDate, lastStockedDate, utcDailyDate } =
	await load("sudoku-daily.ts");
const { generateDaily } = await load("sudoku-daily-generate.ts");

const through = process.argv[2] ?? addDays(utcDailyDate(Date.now()), 365);
if (!isDailyDate(through)) {
	console.error(`Not a date (YYYY-MM-DD): ${through}`);
	process.exit(1);
}

const added = [];
for (
	let date = addDays(lastStockedDate(), 1);
	date <= through;
	date = addDays(date, 1)
) {
	added.push(generateDaily(date));
}
if (added.length > 0) {
	const source = await readFile(stockFile, "utf8");
	const end = source.lastIndexOf("];");
	await writeFile(
		stockFile,
		`${source.slice(0, end)}${added.map((givens) => `\t"${givens}",\n`).join("")}];\n`,
	);
}
console.log(
	`${added.length} dailies added; the stock holds ${DAILY_STOCK.length + added.length}, through ${addDays(lastStockedDate(), added.length)}.`,
);
