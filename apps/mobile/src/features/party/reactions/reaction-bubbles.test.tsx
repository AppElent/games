import { act, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { renderScreen } from "../../../../test/render-screen";
import { ReactionBubbles } from "./reaction-bubbles";
import type { ReactionBubble } from "./use-party-reactions";

/**
 * A Reanimated stand-in that plays animations on a clock the test moves, and
 * skips them under Reduce Motion the way the library does: an animation that
 * doesn't opt out (`ReduceMotion.Never`) takes no time, and a sequence drops
 * every such step but the last.
 */
jest.mock("react-native-reanimated", () => {
	const { useEffect, useRef, useState } = require("react");
	const { View } = require("react-native");
	type MockAnim =
		| number
		| { kind: "timing"; to: number; duration: number; rm?: string }
		| { kind: "delay"; ms: number; anim: MockAnim; rm?: string }
		| { kind: "seq"; anims: MockAnim[]; rm?: string };
	const state = { reduced: false, clock: 0 };
	const listeners = new Set<() => void>();
	const skips = (rm?: string) =>
		rm === "never" ? false : rm === "always" ? true : state.reduced;
	const kept = (anims: MockAnim[]) =>
		anims.filter(
			(a, i) => i === anims.length - 1 || typeof a === "number" || !skips(a.rm),
		);
	const length = (a: MockAnim): number => {
		if (typeof a === "number") return 0;
		if (a.kind === "timing") return skips(a.rm) ? 0 : a.duration;
		if (a.kind === "delay") return (skips(a.rm) ? 0 : a.ms) + length(a.anim);
		let total = 0;
		for (const step of kept(a.anims)) total += length(step);
		return total;
	};
	const valueAt = (a: MockAnim, t: number, from: number): number => {
		if (typeof a === "number") return a;
		if (a.kind === "timing") {
			const len = length(a);
			return t >= len ? a.to : from + ((a.to - from) * t) / len;
		}
		if (a.kind === "delay") {
			const wait = skips(a.rm) ? 0 : a.ms;
			return t < wait ? from : valueAt(a.anim, t - wait, from);
		}
		let current = from;
		let left = t;
		for (const step of kept(a.anims)) {
			const len = length(step);
			if (left < len) return valueAt(step, left, current);
			left -= len;
			current = valueAt(step, len, current);
		}
		return current;
	};
	function useSharedValue(initial: number) {
		const [, setTick] = useState(0);
		const store = useRef({
			anim: initial as MockAnim,
			from: initial,
			start: 0,
		});
		useEffect(() => {
			const listener = () => setTick((tick: number) => tick + 1);
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		}, []);
		// One object for the component's life, as Reanimated gives.
		const shared = useRef(null as { value: number } | null);
		if (!shared.current) {
			const current = () =>
				valueAt(
					store.current.anim,
					state.clock - store.current.start,
					store.current.from,
				);
			shared.current = {
				get value() {
					return current();
				},
				set value(anim: MockAnim) {
					store.current = { anim, from: current(), start: state.clock };
					setTick((tick: number) => tick + 1);
				},
			} as { value: number };
		}
		return shared.current;
	}
	return {
		__esModule: true,
		default: { View },
		ReduceMotion: { System: "system", Always: "always", Never: "never" },
		Easing: { out: (f: unknown) => f, cubic: (t: number) => t },
		useReducedMotion: () => state.reduced,
		useSharedValue,
		useAnimatedStyle: (style: () => object) => style(),
		withTiming: (
			to: number,
			config?: { duration?: number; reduceMotion?: string },
		) => ({
			kind: "timing",
			to,
			duration: config?.duration ?? 300,
			rm: config?.reduceMotion,
		}),
		withDelay: (ms: number, anim: MockAnim, rm?: string) => ({
			kind: "delay",
			ms,
			anim,
			rm,
		}),
		withSequence: (...args: unknown[]) => {
			const rm = typeof args[0] === "string" ? (args.shift() as string) : "";
			return { kind: "seq", anims: args, rm: rm || undefined };
		},
		mockClock: {
			reduce(on: boolean) {
				state.reduced = on;
			},
			reset() {
				state.clock = 0;
			},
			advance(ms: number) {
				state.clock += ms;
				for (const listener of listeners) listener();
			},
		},
	};
});

const clock = (
	jest.requireMock("react-native-reanimated") as {
		mockClock: {
			reduce: (on: boolean) => void;
			reset: () => void;
			advance: (ms: number) => void;
		};
	}
).mockClock;

const bubble = (showMs = 2000): ReactionBubble => ({
	_id: "r1",
	participantId: "ann",
	emoji: "😂",
	sentAt: 0,
	showMs,
});

async function show(showMs?: number) {
	await renderScreen(
		<ReactionBubbles
			bubbles={[bubble(showMs)]}
			senderOf={() => ({ label: "Ann", name: "Ann" })}
		/>,
	);
}

/** The bubble's opacity and how far it has risen, as drawn now. */
function drawn() {
	const style = StyleSheet.flatten(
		screen.getByTestId("reaction-bubble", { includeHiddenElements: true }).props
			.style,
	) as { opacity: number; transform: { translateY: number }[] };
	return { opacity: style.opacity, rise: -style.transform[0].translateY };
}

const advance = (ms: number) => act(async () => clock.advance(ms));

beforeEach(() => {
	clock.reset();
	clock.reduce(false);
});

describe("reaction bubble", () => {
	it("fades in, rises, holds and fades out by the end of its time", async () => {
		await show();
		expect(drawn().opacity).toBe(0);
		await advance(1_000);
		expect(drawn().opacity).toBe(1);
		expect(drawn().rise).toBeGreaterThan(0);
		await advance(1_000);
		expect(drawn().opacity).toBe(0);
	});

	it("still shows with Reduce Motion, without moving", async () => {
		clock.reduce(true);
		await show();
		await advance(100);
		expect(drawn().opacity).toBeGreaterThan(0);
		await advance(900);
		expect(drawn().opacity).toBe(1);
		expect(drawn().rise).toBeCloseTo(0);
		await advance(1_000);
		expect(drawn().opacity).toBe(0);
	});

	it("fits a late arrival into the time it has left", async () => {
		await show(500);
		await advance(250);
		expect(drawn().opacity).toBe(1);
		await advance(250);
		expect(drawn().opacity).toBe(0);
	});
});
