#!/usr/bin/env node
/**
 * Synthesizes Arcade Club's sound effects into packages/core/sounds/*.mp3.
 * Every sound is generated here from sine waves and seeded noise, so the files
 * are original work (dedicated CC0 in packages/core/sounds/LICENSE.md) and
 * regenerate byte-for-byte from this script.
 *
 * Each sound is rendered, measured with ffmpeg's EBU R128 meter, scaled to the
 * shared target loudness, then encoded to mono MP3. The measurements land in
 * packages/core/sounds/LOUDNESS.md.
 *
 * Usage: node scripts/generate-sounds.mjs   (needs ffmpeg with libmp3lame)
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 44_100;
const TARGET_LUFS = -23;
const OUT = fileURLToPath(new URL("../packages/core/sounds/", import.meta.url));

/** Mulberry32: the same noise on every run. */
function rng(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

function buffer(seconds) {
	return new Float64Array(Math.round(seconds * RATE));
}

/** A struck tone: sine plus a little second harmonic, exponential decay. */
function tone(out, { at, freq, dur, gain = 0.5, decay = 6, attack = 0.004 }) {
	const start = Math.round(at * RATE);
	const len = Math.round(dur * RATE);
	for (let i = 0; i < len && start + i < out.length; i += 1) {
		const t = i / RATE;
		const env = Math.min(1, t / attack) * Math.exp(-decay * t);
		// Fade the last 10 ms so the note never clicks off.
		const tail = Math.min(1, (len - i) / (0.01 * RATE));
		const s =
			Math.sin(2 * Math.PI * freq * t) +
			0.25 * Math.sin(2 * Math.PI * 2 * freq * t);
		out[start + i] += gain * env * tail * s;
	}
}

/** A burst of band-limited noise (one-pole high- and low-pass). */
function noise(
	out,
	{ at, dur, gain = 0.5, low = 400, high = 6000, decay = 30, seed },
) {
	const random = rng(seed);
	const start = Math.round(at * RATE);
	const len = Math.round(dur * RATE);
	const hp = Math.exp((-2 * Math.PI * low) / RATE);
	const lp = 1 - Math.exp((-2 * Math.PI * high) / RATE);
	let lpState = 0;
	let hpIn = 0;
	let hpOut = 0;
	for (let i = 0; i < len && start + i < out.length; i += 1) {
		const t = i / RATE;
		const white = random() * 2 - 1;
		lpState += lp * (white - lpState);
		hpOut = hp * (hpOut + lpState - hpIn);
		hpIn = lpState;
		const env = Math.min(1, t / 0.002) * Math.exp(-decay * t);
		out[start + i] += gain * env * hpOut;
	}
}

const NOTE = (semitonesFromA4) => 440 * 2 ** (semitonesFromA4 / 12);

/** Each sound's synthesis. Durations: effects ≤ 1 s, the win ≤ 3 s. */
const SOUNDS = {
	deal: () => {
		const out = buffer(0.42);
		[0, 0.11, 0.22].forEach((at, i) => {
			noise(out, {
				at,
				dur: 0.16,
				low: 1500,
				high: 9000,
				decay: 28,
				seed: 11 + i,
			});
		});
		return out;
	},
	"play-card": () => {
		const out = buffer(0.16);
		noise(out, { at: 0, dur: 0.14, low: 900, high: 5000, decay: 32, seed: 21 });
		tone(out, { at: 0, freq: 180, dur: 0.06, gain: 0.25, decay: 60 });
		return out;
	},
	"dice-roll": () => {
		const out = buffer(0.55);
		const random = rng(31);
		let at = 0;
		for (let i = 0; i < 7; i += 1) {
			noise(out, {
				at,
				dur: 0.05,
				low: 900,
				high: 5000,
				decay: 90,
				gain: 0.7 - i * 0.07,
				seed: 40 + i,
			});
			tone(out, {
				at,
				freq: 700 + random() * 500,
				dur: 0.04,
				gain: 0.12,
				decay: 120,
			});
			at += 0.035 + random() * 0.06;
		}
		return out;
	},
	"your-turn": () => {
		const out = buffer(0.5);
		tone(out, { at: 0, freq: NOTE(7), dur: 0.3, gain: 0.45, decay: 8 });
		tone(out, { at: 0.12, freq: NOTE(12), dur: 0.38, gain: 0.45, decay: 7 });
		return out;
	},
	countdown: () => {
		const out = buffer(0.12);
		tone(out, { at: 0, freq: 1050, dur: 0.11, gain: 0.6, decay: 40 });
		return out;
	},
	"word-guessed": () => {
		const out = buffer(0.5);
		tone(out, { at: 0, freq: NOTE(15), dur: 0.45, gain: 0.45, decay: 7 });
		tone(out, { at: 0.06, freq: NOTE(22), dur: 0.4, gain: 0.25, decay: 9 });
		return out;
	},
	"correct-placement": () => {
		const out = buffer(0.6);
		[3, 7, 10].forEach((n, i) => {
			tone(out, {
				at: i * 0.09,
				freq: NOTE(n),
				dur: 0.42,
				gain: 0.4,
				decay: 8,
			});
		});
		return out;
	},
	"round-won": () => {
		// The encoder adds about 70 ms, so this stays well inside one second.
		const out = buffer(0.86);
		[0, 4, 7].forEach((n, i) => {
			tone(out, {
				at: i * 0.11,
				freq: NOTE(n),
				dur: 0.3,
				gain: 0.38,
				decay: 7,
			});
		});
		tone(out, { at: 0.33, freq: NOTE(12), dur: 0.53, gain: 0.42, decay: 5 });
		return out;
	},
	"game-won": () => {
		const out = buffer(2.4);
		const melody = [
			[0, 0, 0.16],
			[0.15, 4, 0.16],
			[0.3, 7, 0.16],
			[0.45, 12, 0.32],
			[0.78, 7, 0.16],
			[0.93, 12, 1.4],
		];
		for (const [at, n, dur] of melody) {
			tone(out, { at, freq: NOTE(n), dur: dur + 0.25, gain: 0.36, decay: 3.2 });
			tone(out, {
				at,
				freq: NOTE(n - 12),
				dur: dur + 0.25,
				gain: 0.18,
				decay: 3.2,
			});
		}
		// The closing chord rings out under the last note.
		for (const n of [4, 7]) {
			tone(out, { at: 0.93, freq: NOTE(n), dur: 1.45, gain: 0.2, decay: 2.6 });
		}
		return out;
	},
	error: () => {
		const out = buffer(0.32);
		tone(out, { at: 0, freq: 196, dur: 0.13, gain: 0.5, decay: 14 });
		tone(out, { at: 0.15, freq: 147, dur: 0.16, gain: 0.5, decay: 12 });
		return out;
	},
};

function wav(samples) {
	const data = Buffer.alloc(samples.length * 2);
	samples.forEach((s, i) => {
		data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32_767), i * 2);
	});
	const header = Buffer.alloc(44);
	header.write("RIFF", 0);
	header.writeUInt32LE(36 + data.length, 4);
	header.write("WAVEfmt ", 8);
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(1, 22);
	header.writeUInt32LE(RATE, 24);
	header.writeUInt32LE(RATE * 2, 28);
	header.writeUInt16LE(2, 32);
	header.writeUInt16LE(16, 34);
	header.write("data", 36);
	header.writeUInt32LE(data.length, 40);
	return Buffer.concat([header, data]);
}

/**
 * Integrated loudness in LUFS. Short sounds are padded with silence: the
 * meter's absolute gate drops the silent blocks, so padding only lets a sound
 * shorter than one 400 ms block be measured.
 */
function measureLufs(file) {
	const { stderr } = spawnSync(
		"ffmpeg",
		[
			"-hide_banner",
			"-nostats",
			"-i",
			file,
			"-af",
			"apad=pad_dur=1,ebur128",
			"-f",
			"null",
			"-",
		],
		{ encoding: "utf8" },
	);
	const summary = stderr.slice(stderr.lastIndexOf("Summary:"));
	const match = summary.match(/I:\s+(-?[\d.]+) LUFS/);
	if (!match) throw new Error(`No loudness reading for ${file}`);
	return Number(match[1]);
}

function encode(wavFile, mp3File) {
	execFileSync("ffmpeg", [
		"-hide_banner",
		"-loglevel",
		"error",
		"-y",
		"-i",
		wavFile,
		"-ac",
		"1",
		"-ar",
		"22050",
		"-codec:a",
		"libmp3lame",
		"-b:a",
		"48k",
		"-map_metadata",
		"-1",
		"-write_xing",
		"0",
		mp3File,
	]);
}

function seconds(samples) {
	return samples.length / RATE;
}

const work = mkdtempSync(join(tmpdir(), "arcade-sounds-"));
const rows = [];
let total = 0;
try {
	for (const [name, synth] of Object.entries(SOUNDS)) {
		const samples = synth();
		const raw = join(work, `${name}.wav`);
		const mp3 = join(OUT, `${name}.mp3`);
		// Measure the encoded file: the 22 kHz encode drops highs, so a second
		// pass corrects what the first one lost.
		writeFileSync(raw, wav(samples));
		let gain = 10 ** ((TARGET_LUFS - measureLufs(raw)) / 20);
		for (let pass = 0; pass < 3; pass += 1) {
			const scaled = samples.map((s) => s * gain);
			const peak = scaled.reduce((m, s) => Math.max(m, Math.abs(s)), 0);
			if (peak > 0.99) {
				throw new Error(
					`${name} clips at the target loudness (peak ${peak.toFixed(2)})`,
				);
			}
			writeFileSync(raw, wav(scaled));
			encode(raw, mp3);
			gain *= 10 ** ((TARGET_LUFS - measureLufs(mp3)) / 20);
		}
		const size = statSync(mp3).size;
		total += size;
		rows.push(
			`| ${name} | ${seconds(samples).toFixed(2)} s | ${measureLufs(mp3).toFixed(1)} LUFS | ${(size / 1024).toFixed(1)} KB |`,
		);
	}
} finally {
	rmSync(work, { recursive: true, force: true });
}

writeFileSync(
	join(OUT, "LOUDNESS.md"),
	`# Loudness

Written by \`node scripts/generate-sounds.mjs\`; do not edit by hand.
Target ${TARGET_LUFS} LUFS integrated (EBU R128, measured on the encoded MP3).

| Sound | Length | Loudness | Size |
| --- | --- | --- | --- |
${rows.join("\n")}

Total: ${(total / 1024).toFixed(1)} KB.
`,
);
console.log(rows.join("\n"));
console.log(`Total ${(total / 1024).toFixed(1)} KB`);
