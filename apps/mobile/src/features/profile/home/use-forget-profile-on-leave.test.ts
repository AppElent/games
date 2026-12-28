import { renderHook } from "@testing-library/react-native";
import {
	forgetCachedProfile,
	readCachedProfile,
	writeCachedProfile,
} from "./profile-cache";
import { useForgetProfileOnLeave } from "./use-forget-profile-on-leave";

const KEPT = {
	choice: { avatar: "fox", hue: "pink" },
	overview: null,
} as const;

function keep() {
	writeCachedProfile("user:user_ada", KEPT);
}

describe("useForgetProfileOnLeave", () => {
	beforeEach(() => forgetCachedProfile());

	it("keeps the profile through loading and the same account", async () => {
		keep();
		const { rerender } = await renderHook(
			(userId: string | null | undefined) => useForgetProfileOnLeave(userId),
			{ initialProps: undefined },
		);
		await rerender("user_ada");
		await rerender(undefined);
		await rerender("user_ada");
		expect(readCachedProfile("user:user_ada")).toEqual(KEPT);
	});

	it.each([
		["signing out", null],
		["another account", "user_bo"],
	])("forgets it on %s", async (_, next) => {
		keep();
		const { rerender } = await renderHook(
			(userId: string | null | undefined) => useForgetProfileOnLeave(userId),
			{ initialProps: "user_ada" as string | null },
		);
		await rerender(next);
		expect(readCachedProfile("user:user_ada")).toBeNull();
	});
});
