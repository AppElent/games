import { readdirSync, readFileSync, statSync } from "node:fs";
import { SOUND_EVENTS, SOUND_FILES } from "@arcadeclub/core/sound";
import { describe, expect, it } from "vitest";

const SOUNDS_DIR = new URL("../packages/core/sounds/", import.meta.url);

/** MPEG-2 Layer III bitrates in kbit/s, by header index. */
const KBPS = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES = [22_050, 24_000, 16_000];

/**
 * How long an encoded MP3 plays, counted from its frames: the encoder's
 * padding included, which a synthesis length leaves out. The files are
 * MPEG-2 Layer III (576 samples a frame), as the generator writes them.
 */
function mp3Seconds(file: URL): number {
	const bytes = readFileSync(file);
	let at = 0;
	if (bytes.toString("latin1", 0, 3) === "ID3") {
		// A syncsafe size: seven bits a byte.
		at =
			10 + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9]);
	}
	let samples = 0;
	let rate = 0;
	while (at + 4 <= bytes.length) {
		if (bytes[at] !== 0xff || (bytes[at + 1] & 0xfe) !== 0xf2) {
			throw new Error(
				`${file.pathname}: not an MPEG-2 Layer III frame at ${at}`,
			);
		}
		const kbps = KBPS[bytes[at + 2] >> 4];
		rate = RATES[(bytes[at + 2] >> 2) & 3];
		const padding = (bytes[at + 2] >> 1) & 1;
		at += Math.floor((72 * kbps * 1000) / rate) + padding;
		samples += 576;
	}
	return samples / rate;
}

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

	it("keeps every effect within a second and the game won within three", () => {
		for (const event of SOUND_EVENTS) {
			const limit = event === "gameWon" ? 3 : 1;
			const file = new URL(`${SOUND_FILES[event]}.mp3`, SOUNDS_DIR);
			expect(mp3Seconds(file), event).toBeLessThanOrEqual(limit);
		}
	});

	it("records the licence next to the files", () => {
		expect(readdirSync(SOUNDS_DIR)).toContain("LICENSE.md");
	});
});
