// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A stand-in for the browser's AudioContext that records what plays. */
class FakeContext {
	static made: FakeContext[] = [];
	state: AudioContextState | "interrupted" = "suspended";
	destination = {};
	sources: { stop: ReturnType<typeof vi.fn>; started: boolean }[] = [];
	constructor() {
		FakeContext.made.push(this);
	}
	resume = vi.fn(async () => {
		this.state = "running";
	});
	decodeAudioData = vi.fn(async () => ({}) as AudioBuffer);
	createBufferSource() {
		const source = {
			buffer: null,
			connect: vi.fn(),
			stop: vi.fn(),
			started: false,
			onended: null,
			start() {
				source.started = true;
			},
		};
		this.sources.push(source);
		return source;
	}
}

async function freshPlayer() {
	vi.resetModules();
	return import("../player");
}

/** Lets the fetch and decode of every sound settle. */
async function loaded() {
	for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

describe("web sound player", () => {
	let cleanup: () => void = () => {};
	beforeEach(() => {
		FakeContext.made = [];
		// Node's own localStorage shadows jsdom's and is off without a file.
		const store = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => store.get(key) ?? null,
			setItem: (key: string, value: string) => store.set(key, value),
		});
		vi.stubGlobal("AudioContext", FakeContext);
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(8) })),
		);
	});
	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
	});

	it("makes no audio until the first gesture, then plays", async () => {
		const player = await freshPlayer();
		cleanup = player.unlockOnFirstGesture();
		player.playSound("deal");
		expect(FakeContext.made).toHaveLength(0);
		document.dispatchEvent(new Event("pointerdown"));
		await loaded();
		const [ctx] = FakeContext.made;
		expect(ctx.state).toBe("running");
		player.playSound("deal");
		expect(ctx.sources.at(-1)?.started).toBe(true);
	});

	it("starts again on the next gesture after the browser suspends it", async () => {
		const player = await freshPlayer();
		cleanup = player.unlockOnFirstGesture();
		document.dispatchEvent(new Event("pointerdown"));
		await loaded();
		const [ctx] = FakeContext.made;
		ctx.state = "interrupted";
		player.playSound("deal");
		expect(ctx.sources).toHaveLength(0);
		document.dispatchEvent(new Event("keydown"));
		await loaded();
		expect(ctx.state).toBe("running");
		expect(FakeContext.made).toHaveLength(1);
	});

	it("plays nothing with Sound off and cuts what is playing", async () => {
		const player = await freshPlayer();
		const setting = await import("../setting");
		cleanup = player.unlockOnFirstGesture();
		document.dispatchEvent(new Event("pointerdown"));
		await loaded();
		const [ctx] = FakeContext.made;
		player.playSound("gameWon");
		setting.setSoundSetting("off");
		expect(ctx.sources[0].stop).toHaveBeenCalled();
		player.playSound("deal");
		expect(ctx.sources).toHaveLength(1);
	});

	it("cuts only win sounds for the next round", async () => {
		const player = await freshPlayer();
		cleanup = player.unlockOnFirstGesture();
		document.dispatchEvent(new Event("pointerdown"));
		await loaded();
		const [ctx] = FakeContext.made;
		player.playSound("gameWon");
		player.playSound("deal");
		player.stopWinSounds();
		expect(ctx.sources[0].stop).toHaveBeenCalled();
		expect(ctx.sources[1].stop).not.toHaveBeenCalled();
	});

	it("takes Sound off from another tab", async () => {
		vi.resetModules();
		const setting = await import("../setting");
		expect(setting.soundIsOn()).toBe(true);
		window.dispatchEvent(
			new StorageEvent("storage", { key: "sound", newValue: "off" }),
		);
		expect(setting.soundIsOn()).toBe(false);
	});
});
