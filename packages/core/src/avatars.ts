/**
 * The 24 player avatars and six player hues (APP-1233). Original APP-1230
 * artwork © AppElent, under the app licence. Source:
 * designs/app-1230-sources/pages/kit.js, AVATARS and hueFor: copied, not redrawn.
 * Both apps draw `avatarSvg` (the web as an image, the phone with `SvgXml`), so
 * an avatar looks the same everywhere.
 */

export const PLAYER_HUES = [
	"cyan",
	"green",
	"pink",
	"orange",
	"amber",
	"violet",
] as const;
export type PlayerHue = (typeof PLAYER_HUES)[number];

/** The bright art hue of each disc: the same in both themes, like the game art. */
export const HUE_FILL: Record<PlayerHue, string> = {
	cyan: "#22d3ee",
	green: "#34d399",
	pink: "#f472b6",
	orange: "#fb923c",
	amber: "#fbbf24",
	violet: "#a78bfa",
};

/** The ink every motif and initial is drawn in. */
export const AVATAR_INK = "#0f172a";

const K = AVATAR_INK;
const S = (d: string, w = 3.5) =>
	`<path d="${d}" fill="none" stroke="${K}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const F = (d: string) =>
	`<path d="${d}" fill="${K}" stroke="${K}" stroke-width="1.5" stroke-linejoin="round"/>`;
const dot = (x: number, y: number, r = 3) =>
	`<circle cx="${x}" cy="${y}" r="${r}" fill="${K}"/>`;

/** The picker's order, as the contact sheet draws them. */
export const AVATAR_MOTIFS = [
	"cat",
	"bear",
	"fox",
	"owl",
	"frog",
	"rabbit",
	"panda",
	"robot",
	"ghost",
	"alien",
	"octopus",
	"chick",
	"rocket",
	"planet",
	"star",
	"moon",
	"sun",
	"bolt",
	"crown",
	"die",
	"cactus",
	"mushroom",
	"headphones",
	"pawn",
] as const;
export type AvatarMotif = (typeof AVATAR_MOTIFS)[number];

/** Each motif's drawing on a 64 viewBox; `ha` is the disc's hue, for cut-outs. */
const MOTIFS: Record<AvatarMotif, (ha: string) => string> = {
	cat: () =>
		F("M16 27L19 11 30 20ZM48 27L45 11 34 20Z") +
		dot(25, 33, 3.2) +
		dot(39, 33, 3.2) +
		F("M30 39h4l-2 2.5z") +
		S("M26 44q3 3 6 0q3 3 6 0", 3),
	bear: () =>
		dot(17, 18, 7.5) +
		dot(47, 18, 7.5) +
		dot(25, 31, 3) +
		dot(39, 31, 3) +
		`<ellipse cx="32" cy="43" rx="9.5" ry="7.5" fill="none" stroke="${K}" stroke-width="3.2"/>` +
		`<ellipse cx="32" cy="40.5" rx="3.2" ry="2.3" fill="${K}"/>`,
	fox: () =>
		F("M12 31L16 9 29 20ZM52 31L48 9 35 20Z") +
		S("M13 37Q22 36 32 47Q42 36 51 37Q45 53 32 55Q19 53 13 37Z", 3.2) +
		dot(24, 31, 2.8) +
		dot(40, 31, 2.8) +
		dot(32, 47, 2.8),
	owl: () =>
		`<circle cx="23" cy="30" r="9" fill="none" stroke="${K}" stroke-width="3.5"/><circle cx="41" cy="30" r="9" fill="none" stroke="${K}" stroke-width="3.5"/>` +
		dot(23, 30, 3.6) +
		dot(41, 30, 3.6) +
		F("M29 41h6l-3 6z") +
		S("M15 15l8 5M49 15l-8 5"),
	frog: () =>
		`<circle cx="21" cy="22" r="8" fill="none" stroke="${K}" stroke-width="3.5"/><circle cx="43" cy="22" r="8" fill="none" stroke="${K}" stroke-width="3.5"/>` +
		dot(21, 22, 3.2) +
		dot(43, 22, 3.2) +
		S("M15 38q17 15 34 0") +
		dot(28, 33, 1.7) +
		dot(36, 33, 1.7),
	rabbit: () =>
		`<rect x="20" y="5" width="8.5" height="22" rx="4.25" fill="${K}"/><rect x="35.5" y="5" width="8.5" height="22" rx="4.25" fill="${K}"/>` +
		dot(25, 36, 3) +
		dot(39, 36, 3) +
		F("M29.5 42h5l-2.5 3z") +
		S("M32 45v3M28 49q4 3 8 0", 2.6),
	panda: (ha: string) =>
		dot(16, 18, 7) +
		dot(48, 18, 7) +
		`<ellipse cx="23" cy="33" rx="6" ry="8.5" transform="rotate(28 23 33)" fill="${K}"/><ellipse cx="41" cy="33" rx="6" ry="8.5" transform="rotate(-28 41 33)" fill="${K}"/>` +
		`<circle cx="24" cy="32" r="2.3" fill="${ha}"/><circle cx="40" cy="32" r="2.3" fill="${ha}"/>` +
		`<ellipse cx="32" cy="43" rx="3.6" ry="2.6" fill="${K}"/>`,
	robot: () =>
		`<rect x="16" y="20" width="32" height="28" rx="6" fill="none" stroke="${K}" stroke-width="3.5"/>` +
		S("M32 20v-7M12 30v8M52 30v8") +
		dot(32, 10, 3.5) +
		`<rect x="22" y="27" width="7" height="7" rx="1.5" fill="${K}"/><rect x="35" y="27" width="7" height="7" rx="1.5" fill="${K}"/>` +
		S("M24 41h16", 3),
	ghost: () =>
		S("M18 50V30a14 14 0 0 1 28 0v20l-4.7-4-4.6 4-4.7-4-4.7 4-4.6-4z") +
		`<ellipse cx="27" cy="31" rx="2.6" ry="3.6" fill="${K}"/><ellipse cx="37" cy="31" rx="2.6" ry="3.6" fill="${K}"/>` +
		dot(32, 40, 2.6),
	alien: () =>
		S("M20 31Q18 17 32 16Q46 17 44 31Q42 46 32 50Q22 46 20 31Z", 3.2) +
		`<ellipse cx="26" cy="31" rx="5.5" ry="3.2" transform="rotate(32 26 31)" fill="${K}"/><ellipse cx="38" cy="31" rx="5.5" ry="3.2" transform="rotate(-32 38 31)" fill="${K}"/>` +
		S("M24 17l-4-8M40 17l4-8", 3) +
		dot(20, 8, 3) +
		dot(44, 8, 3) +
		S("M29 42h6", 2.6),
	octopus: () =>
		S("M16 38a16 16 0 0 1 32 0z", 3.4) +
		S(
			"M18 39q-2 8-7 10M25 39q0 10-3 14M32 39v14M39 39q0 10 3 14M46 39q2 8 7 10",
			3.2,
		) +
		dot(26, 30, 2.8) +
		dot(38, 30, 2.8),
	chick: () =>
		S("M27 14q3-7 6 1q4-5 5 3", 3) +
		dot(24, 30, 3) +
		dot(40, 30, 3) +
		F("M26 37l6 7 6-7z") +
		S("M15 40q4 4 9 2M49 40q-4 4-9 2", 3),
	rocket: () =>
		S("M32 10C42 18 44 30 40 42H24C20 30 22 18 32 10Z") +
		dot(32, 26, 4.5) +
		S("M24 35l-8 10 8-1M40 35l8 10-8-1") +
		F("M28 46l4 8 4-8z"),
	planet: () =>
		`<circle cx="32" cy="32" r="12.5" fill="none" stroke="${K}" stroke-width="3.5"/><ellipse cx="32" cy="32" rx="25" ry="8" transform="rotate(-22 32 32)" fill="none" stroke="${K}" stroke-width="3.5"/>` +
		dot(14, 15, 2) +
		dot(51, 50, 1.8),
	star: () =>
		S(
			"M32 12l5.9 12 13.1 1.9-9.5 9.3 2.2 13.1L32 42.1l-11.7 6.2 2.2-13.1L13 25.9 26.1 24z",
		) +
		dot(28.3, 31, 1.9) +
		dot(35.7, 31, 1.9),
	moon: () =>
		F("M38 12A20 20 0 1 0 51 44 16 16 0 1 1 38 12Z") +
		S("M47 16v6M44 19h6", 2.8),
	sun: () =>
		dot(32, 32, 10) +
		S(
			"M32 11v6M32 47v6M11 32h6M47 32h6M17 17l4 4M43 43l4 4M47 17l-4 4M21 43l-4 4",
		),
	bolt: () => F("M35 10L18 36h12l-3 18 19-28H34z"),
	crown: () =>
		S("M14 42l2-22 9 10 7-14 7 14 9-10 2 22z") +
		S("M14 49h36") +
		dot(16, 18, 2.6) +
		dot(32, 14, 2.6) +
		dot(48, 18, 2.6),
	die: (ha: string) =>
		`<rect x="16" y="16" width="32" height="32" rx="7" fill="${K}"/><circle cx="24" cy="24" r="3.2" fill="${ha}"/><circle cx="32" cy="32" r="3.2" fill="${ha}"/><circle cx="40" cy="40" r="3.2" fill="${ha}"/>`,
	cactus: () =>
		S(
			"M27 51V18a5 5 0 0 1 10 0v33M27 37h-5a4 4 0 0 1-4-4v-7M37 32h5a4 4 0 0 0 4-4v-6M19 51h26",
		),
	mushroom: (ha: string) =>
		F("M12 32a20 18 0 0 1 40 0z") +
		`<circle cx="24" cy="24" r="3.5" fill="${ha}"/><circle cx="38" cy="21" r="3" fill="${ha}"/><circle cx="41" cy="29" r="2" fill="${ha}"/>` +
		S("M25 32v12a4 4 0 0 0 4 4h6a4 4 0 0 0 4-4V32"),
	headphones: () =>
		S("M16 41v-9a16 16 0 0 1 32 0v9") +
		`<rect x="12" y="36" width="9.5" height="15" rx="3.5" fill="${K}"/><rect x="42.5" y="36" width="9.5" height="15" rx="3.5" fill="${K}"/>`,
	pawn: () =>
		dot(32, 19, 6.8) +
		F("M27 28h10l-2 3q1 9 5 13H24q4-4 5-13z") +
		`<rect x="19" y="45" width="26" height="6" rx="3" fill="${K}"/>`,
};

export function isAvatarMotif(value: unknown): value is AvatarMotif {
	return (
		typeof value === "string" &&
		(AVATAR_MOTIFS as readonly string[]).includes(value)
	);
}

export function isPlayerHue(value: unknown): value is PlayerHue {
	return (
		typeof value === "string" &&
		(PLAYER_HUES as readonly string[]).includes(value)
	);
}

/** A stable hue from a name, for a player who has not picked one (kit.js `hueFor`). */
export function hueFor(name: string): PlayerHue {
	let hash = 0;
	for (const char of name) {
		hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	}
	return PLAYER_HUES[hash % PLAYER_HUES.length];
}

/** The letter on the disc of a player without an avatar. */
export function initialOf(name: string): string {
	const first = [...name.trim()][0];
	return first ? first.toLocaleUpperCase() : "?";
}

/** What a seat or profile says about its avatar; both may be absent. */
export type AvatarChoice = {
	avatar?: AvatarMotif | null;
	hue?: PlayerHue | null;
};

/** What to draw for a player: their pick, or the initial on their name's hue. */
export type ResolvedAvatar = {
	hue: PlayerHue;
	motif: AvatarMotif | null;
	initial: string;
};

export function resolveAvatar(
	name: string,
	choice: AvatarChoice = {},
): ResolvedAvatar {
	return {
		hue: choice.hue ?? hueFor(name),
		motif: choice.avatar ?? null,
		initial: initialOf(name),
	};
}

const escapeXml = (text: string) =>
	text.replace(
		/[<>&"']/g,
		(char) =>
			({
				"<": "&lt;",
				">": "&gt;",
				"&": "&amp;",
				'"': "&quot;",
				"'": "&apos;",
			})[char] ?? char,
	);

/**
 * The whole avatar as one SVG: the hue disc with the motif, or with the
 * initial. Decorative: the player's name is the accessible label beside it.
 */
export function avatarSvg(avatar: ResolvedAvatar): string {
	const fill = HUE_FILL[avatar.hue];
	const inner = avatar.motif
		? MOTIFS[avatar.motif](fill)
		: `<text x="32" y="33" text-anchor="middle" dominant-baseline="central" font-family="-apple-system, system-ui, sans-serif" font-size="28" font-weight="800" fill="${K}">${escapeXml(avatar.initial)}</text>`;
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="${fill}"/>${inner}</svg>`;
}
