import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { headLocale, pageHead, pageTitle } from "../page-title";

describe("pageTitle", () => {
	it("puts the page's own name before the brand, in the given language", () => {
		expect(pageTitle("nl", (m) => m.common.pageTitles.account)).toBe(
			"Account · Arcade Club",
		);
		expect(pageTitle("nl", (m) => m.common.pageTitles.dashboard)).toBe(
			"Mijn spellen · Arcade Club",
		);
		expect(pageTitle("en", (m) => m.common.pageTitles.dashboard)).toBe(
			"My games · Arcade Club",
		);
	});
});

describe("headLocale", () => {
	it("reads the locale the root loader resolved", () => {
		expect(headLocale([{ loaderData: { locale: "nl" } }, {}])).toBe("nl");
	});

	it("falls back to English when the root data is missing or unknown", () => {
		expect(headLocale([])).toBe("en");
		expect(headLocale([{ loaderData: undefined }])).toBe("en");
		expect(headLocale([{ loaderData: { locale: "de" } }])).toBe("en");
	});
});

describe("pageHead", () => {
	it("returns a title meta entry for the route's head()", () => {
		expect(
			pageHead(
				[{ loaderData: { locale: "nl" } }],
				(m) => m.catalog.chess.title,
			),
		).toEqual({ meta: [{ title: "Schaken · Arcade Club" }] });
	});
});

function routeFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return routeFiles(path);
		return path.endsWith(".tsx") ? [path] : [];
	});
}

it("gives every page route its own document title", () => {
	const missing = routeFiles("src/routes").filter((path) => {
		const source = readFileSync(path, "utf8");
		// The root sets the brand title for the home page; redirect-only
		// routes render nothing.
		if (path.endsWith("__root.tsx") || path.endsWith("routes/index.tsx")) {
			return false;
		}
		return (
			/\bcomponent:/.test(source) && !/\bhead:[\s\S]*?\bpageHead\(/.test(source)
		);
	});
	expect(missing).toEqual([]);
});
