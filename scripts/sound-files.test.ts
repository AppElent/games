import { readdirSync, statSync } from "node:fs";
import { SOUND_EVENTS, SOUND_FILES } from "@arcadeclub/core/sound";
import { describe, expect, it } from "vitest";

const SOUNDS_DIR = new URL("../packages/core/sounds/", import.meta.url);

describe("sound files", () => {
	it("has one file per event, all of them under 300 KB", () => {
		const files = readdirSync(SOUNDS_DIR).filter((f) => f.endsWith(".mp3"));
		expect(files.sort()).toEqual(
			SOUND_EVENTS.map((event) => `${SOUND_FILES[event]}.mp3`).sort(),
		);
		const total = files.reduce(
			(sum, file) => sum + statSync(new URL(file, SOUNDS_DIR)).size,
			0,
		);
		expect(total).toBeLessThan(300 * 1024);
	});

	it("records the licence next to the files", () => {
		expect(readdirSync(SOUNDS_DIR)).toContain("LICENSE.md");
	});
});
