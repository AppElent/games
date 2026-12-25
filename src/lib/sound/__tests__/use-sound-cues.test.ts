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

	it("stops a win sound when a rematch opens, though nothing plays", () => {
		const { rerender } = renderHook(
			({ state }: { state: SoundState }) => useSoundCues(state),
			{ initialProps: { state: { rolls: 9, won: false } as SoundState } },
		);
		rerender({ state: { rolls: 9, won: true } });
		expect(player.played).toEqual(["gameWon"]);
		player.winsStopped = 0;
		rerender({ state: { rolls: 0, won: false, myTurn: false } });
		expect(player.played).toEqual(["gameWon"]);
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
		// The tab slept: it wakes with the clock half a second past the 3 s tick.
		clock = 7_500;
		vi.advanceTimersByTime(200);
		expect(player.played).toEqual([]);
	});

	it("keeps ticking when the server clock jumps ahead", () => {
		vi.useFakeTimers({ now: 0 });
		let offset = 0;
		renderHook(() => useCountdownSound(10_000, () => Date.now() + offset));
		vi.advanceTimersByTime(4_000);
		// A heartbeat corrects the clock two seconds forward.
		offset = 2_000;
		vi.advanceTimersByTime(4_000);
		expect(player.played).toHaveLength(4);
	});

	it("does not repeat a tick on resume, but starts over for a new turn", () => {
		vi.useFakeTimers({ now: 0 });
		const { rerender } = renderHook(
			({ endsAt, turn }: { endsAt: number | null; turn: string }) =>
				useCountdownSound(endsAt, Date.now, turn),
			{ initialProps: { endsAt: 10_000 as number | null, turn: "a" } },
		);
		// The 5 s tick sounds, then the describer pauses with 4.85 s left.
		vi.advanceTimersByTime(5_150);
		expect(player.played).toHaveLength(1);
		rerender({ endsAt: null, turn: "a" });
		vi.advanceTimersByTime(10_000);
		// Resumed: the deadline moved, the turn did not. 4, 3, 2, 1 follow.
		rerender({ endsAt: Date.now() + 4_850, turn: "a" });
		vi.advanceTimersByTime(6_000);
		expect(player.played).toHaveLength(5);
		// The next turn counts all five again.
		rerender({ endsAt: Date.now() + 10_000, turn: "b" });
		vi.advanceTimersByTime(11_000);
		expect(player.played).toHaveLength(10);
	});

	it("never repeats a tick when the server clock jumps back", () => {
		vi.useFakeTimers({ now: 0 });
		let offset = 0;
		renderHook(() => useCountdownSound(10_000, () => Date.now() + offset));
		vi.advanceTimersByTime(6_050);
		offset = -1_000;
		vi.advanceTimersByTime(5_000);
		expect(player.played).toHaveLength(5);
	});
});
