import { SignOutOfflineError, signOutWhenOnline } from "./sign-out";

function fakeClerk(sessionsAfterSignOut: { id: string }[]) {
	const clerk = {
		client: { signedInSessions: [{ id: "sess_1" }] },
		signOut: jest.fn(async () => {
			clerk.client = { signedInSessions: sessionsAfterSignOut };
		}),
		setActive: jest.fn(async () => {}),
	};
	return clerk;
}

describe("signOutWhenOnline", () => {
	it("signs out when the server takes it", async () => {
		const clerk = fakeClerk([]);
		await signOutWhenOnline(clerk, true);
		expect(clerk.signOut).toHaveBeenCalledTimes(1);
		expect(clerk.setActive).not.toHaveBeenCalled();
	});

	it("refuses offline without touching the session", async () => {
		const clerk = fakeClerk([]);
		await expect(signOutWhenOnline(clerk, false)).rejects.toBeInstanceOf(
			SignOutOfflineError,
		);
		expect(clerk.signOut).not.toHaveBeenCalled();
	});

	// Clerk swallows the network error and drops the session only locally;
	// the cached client would sign the account back in at the next start.
	it("puts the session back when the request never arrived", async () => {
		const clerk = fakeClerk([{ id: "sess_1" }]);
		await expect(signOutWhenOnline(clerk, true)).rejects.toBeInstanceOf(
			SignOutOfflineError,
		);
		expect(clerk.setActive).toHaveBeenCalledWith({ session: "sess_1" });
	});
});
