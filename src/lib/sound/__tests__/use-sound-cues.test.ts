// @vitest-environment jsdom
import type { SoundState } from "@arcadeclub/core/sound";
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCountdownSound, useSoundCues } from "../use-sound-cues";

const player = vi.hoisted(() => ({
	played: [] as string[],
	winsStopped: 0,
}));

vi.mock("../player", () => ({
	playSound: (event: string) => player.played.push(event),
	stopWinSounds: () => {
		player.winsStopped += 1;
	},
}));

beforeEach(() => {
	player.played = [];
	player.winsStopped = 0;
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe("useSoundCues", () => {
	it("is silent on the first state, then plays each change once", () => {
		const { rerender } = renderHook(
			({ state }: { state: SoundState | null }) => useSoundCues(state),
			{ initialProps: { state: null as SoundState | null } },
		);
		rerender({ state: { rolls: 2 } });
		expect(player.played).toEqual([]);
		rerender({ state: { rolls: 3 } });
		// A fresh object with the same contents is no change.
		rerender({ state: { rolls: 3 } });
		expect(player.played).toEqual(["diceRoll"]);
		expect(player.winsStopped).toBe(1);
	});

	it("starts over silently for a new viewer", () => {
		const { rerender } = renderHook(
			({ state, viewer }: { state: SoundState; viewer: string }) =>
				useSoundCues(state, viewer),
			{ initialProps: { state: { placed: 0 }, viewer: "" } },
		);
		rerender({ state: { placed: 4 }, viewer: "me" });
		expect(player.played).toEqual([]);
		rerender({ state: { placed: 5 }, viewer: "me" });
		expect(player.played).toEqual(["correctPlacement"]);
	});
});

describe("useCountdownSound", () => {
	it("ticks the last five seconds and stops when the clock does", () => {
		vi.useFakeTimers({ now: 0 });
		const { rerender } = renderHook(
			({ endsAt }: { endsAt: number | null }) => useCountdownSound(endsAt),
			{ initialProps: { endsAt: 10_000 as number | null } },
		);
		// Ticks at 5, 6 and 7 s of a clock that ends at 10 s.
		vi.advanceTimersByTime(7_000);
		expect(player.played).toEqual(["countdown", "countdown", "countdown"]);
		rerender({ endsAt: null });
		vi.advanceTimersByTime(5_000);
		expect(player.played).toHaveLength(3);
	});

	it("skips a tick that comes too late", () => {
		vi.useFakeTimers({ now: 0 });
		let clock = 0;
		renderHook(() => useCountdownSound(10_000, () => clock));
		// The tab slept: the 5 s tick fires with the clock already at 7 s.
		clock = 7_000;
		vi.advanceTimersByTime(5_000);
		expect(player.played).toEqual([]);
	});
});
