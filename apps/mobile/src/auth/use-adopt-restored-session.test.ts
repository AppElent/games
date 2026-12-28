import {
	adoptRestoredSessions,
	sessionToAdopt,
} from "./use-adopt-restored-session";

const restored = {
	lastActiveSessionId: "sess_1",
	signedInSessions: [{ id: "sess_1" }],
	signIn: { status: null },
	signUp: { status: null },
};

describe("sessionToAdopt", () => {
	it("takes the server's last session after an offline start", () => {
		expect(sessionToAdopt({ status: "degraded" }, restored)).toBe("sess_1");
	});

	it.each([
		["a start that reached Clerk", { status: "ready" }, restored],
		["a session already active", { status: "degraded", session: {} }, restored],
		["no client yet", { status: "degraded" }, null],
		[
			"a signed-out client",
			{ status: "degraded" },
			{ ...restored, lastActiveSessionId: null, signedInSessions: [] },
		],
		[
			"a session the client no longer holds",
			{ status: "degraded" },
			{ ...restored, signedInSessions: [] },
		],
		[
			"an in-app sign-in, which activates its own session",
			{ status: "degraded" },
			{ ...restored, signIn: { status: "complete" } },
		],
		[
			"an in-app sign-up",
			{ status: "degraded" },
			{ ...restored, signUp: { status: "complete" } },
		],
	])("leaves %s alone", (_, clerk, client) => {
		expect(sessionToAdopt(clerk, client)).toBeNull();
	});
});

describe("adoptRestoredSessions", () => {
	function fakeClerk() {
		let listener: ((r: { client?: typeof restored | null }) => void) | null =
			null;
		const clerk = {
			status: "degraded",
			session: undefined as unknown,
			setActive: jest.fn(async () => {}),
			addListener: jest.fn((l: typeof listener) => {
				listener = l;
				return () => {
					listener = null;
				};
			}),
			emit: (client: typeof restored | null) => listener?.({ client }),
		};
		return clerk;
	}

	it("activates the restored session once, and again after a failure", async () => {
		const clerk = fakeClerk();
		const stop = adoptRestoredSessions(clerk);
		clerk.emit(null);
		expect(clerk.setActive).not.toHaveBeenCalled();

		clerk.setActive.mockRejectedValueOnce(new Error("network"));
		clerk.emit(restored);
		clerk.emit(restored);
		expect(clerk.setActive).toHaveBeenCalledTimes(1);
		await Promise.resolve();

		clerk.emit(restored);
		expect(clerk.setActive).toHaveBeenCalledTimes(2);
		expect(clerk.setActive).toHaveBeenLastCalledWith({ session: "sess_1" });

		stop();
		clerk.emit(restored);
		expect(clerk.setActive).toHaveBeenCalledTimes(2);
	});
});
