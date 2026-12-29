import * as convexReact from "convex/react";
import * as cached from "convex-helpers/react/cache";

jest.unmock("../convex/query-cache");

describe("query-cache", () => {
	// The retaining cache would keep page subscriptions after Profile closes.
	it("passes usePaginatedQuery through unretained, from convex/react", () => {
		const { usePaginatedQuery } =
			jest.requireActual<typeof import("./query-cache")>("./query-cache");
		expect(usePaginatedQuery).toBeDefined();
		expect(usePaginatedQuery).toBe(convexReact.usePaginatedQuery);
		expect(usePaginatedQuery).not.toBe(cached.usePaginatedQuery);
	});
});
