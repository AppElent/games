import { describe, expect, it } from "vitest";
import { parseSearch, stringifySearch } from "../search-params";

describe("search params", () => {
	it("keeps codes made of digits as strings", () => {
		expect(parseSearch("?code=234567")).toEqual({ code: "234567" });
		expect(parseSearch("?code=3E2345&token=true")).toEqual({
			code: "3E2345",
			token: "true",
		});
	});

	it("reads back what it writes", () => {
		const search = { code: "234567", d: 2, redirect: "/friend?code=K7QM2X" };
		expect(parseSearch(stringifySearch(search))).toEqual({
			code: "234567",
			d: "2",
			redirect: "/friend?code=K7QM2X",
		});
	});

	it("writes nothing for an empty search", () => {
		expect(stringifySearch({})).toBe("");
		expect(parseSearch("")).toEqual({});
	});
});
