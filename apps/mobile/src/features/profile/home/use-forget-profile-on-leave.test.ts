import { renderHook } from "@testing-library/react-native";
import {
	forgetCachedProfile,
	readCachedProfile,
	writeCachedProfile,
} from "./profile-cache";
import { useForgetProfileOnLeave } from "./use-forget-profile-on-leave";

const KEPT = {
	choice: { avatar: "fox", hue: "pink", userId: "user_ada" },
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

	it("forgets it when the app opens on a session that lapsed", async () => {
		keep();
		const { rerender } = await renderHook(
			(userId: string | null | undefined) => useForgetProfileOnLeave(userId),
			{ initialProps: undefined },
		);
		await rerender(null);
		expect(readCachedProfile("user:user_ada")).toBeNull();
	});

	it("keeps the next account's profile it already wrote", async () => {
		const { rerender } = await renderHook(
			(userId: string | null | undefined) => useForgetProfileOnLeave(userId),
			{ initialProps: "user_ada" as string | null },
		);
		// Bo's Profile wrote its answer before this effect ran.
		const bo = {
			choice: { ...KEPT.choice, userId: "user_bo" },
			overview: null,
		};
		writeCachedProfile("user:user_bo", bo);
		await rerender("user_bo");
		expect(readCachedProfile("user:user_bo")).toEqual(bo);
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
