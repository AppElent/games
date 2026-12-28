import { SignOutOfflineError, signOutOnServer } from "./sign-out";

const networkError = Object.assign(new Error("Network error"), {
	code: "network_error",
});

function fakeClerk(removeSessions: () => Promise<unknown>) {
	return {
		client: { removeSessions: jest.fn(removeSessions) },
		signOut: jest.fn(async () => {}),
	};
}

describe("signOutOnServer", () => {
	it("removes the sessions on the server, then signs out here", async () => {
		const clerk = fakeClerk(async () => {});
		await signOutOnServer(clerk);
		expect(clerk.client.removeSessions).toHaveBeenCalledTimes(1);
		expect(clerk.signOut).toHaveBeenCalledTimes(1);
	});

	// Clerk's signOut would swallow this and drop the session only locally;
	// the cached client would sign the account back in at the next start.
	it("changes nothing when Clerk can't be reached", async () => {
		const clerk = fakeClerk(() => Promise.reject(networkError));
		await expect(signOutOnServer(clerk)).rejects.toBeInstanceOf(
			SignOutOfflineError,
		);
		expect(clerk.signOut).not.toHaveBeenCalled();
	});

	it("passes on any other failure", async () => {
		const refused = new Error("refused");
		const clerk = fakeClerk(() => Promise.reject(refused));
		await expect(signOutOnServer(clerk)).rejects.toBe(refused);
		expect(clerk.signOut).not.toHaveBeenCalled();
	});
});
