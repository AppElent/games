/**
 * Sound effects shared by web and the phone: the event list, the files, the
 * synced on/off setting, and which game changes make which sound. Players live
 * in each app (`src/lib/sound`, `apps/mobile/src/feedback/sound.ts`); the MP3s
 * live in `packages/core/sounds/`, made by `scripts/generate-sounds.mjs`.
 */

export const SOUND_EVENTS = [
	"deal",
	"playCard",
	"diceRoll",
	"yourTurn",
	"countdown",
	"wordGuessed",
	"correctPlacement",
	"roundWon",
	"gameWon",
	"error",
] as const;

export type SoundEvent = (typeof SOUND_EVENTS)[number];

/** Each event's file in `packages/core/sounds/`, without `.mp3`. */
export const SOUND_FILES: Record<SoundEvent, string> = {
	deal: "deal",
	playCard: "play-card",
	diceRoll: "dice-roll",
	yourTurn: "your-turn",
	countdown: "countdown",
	wordGuessed: "word-guessed",
	correctPlacement: "correct-placement",
	roundWon: "round-won",
	gameWon: "game-won",
	error: "error",
};

/** The sounds that may still ring when the next round is dealt. */
export const WIN_SOUNDS: readonly SoundEvent[] = ["roundWon", "gameWon"];

/** A new deal cuts a win sound short, so it never runs into the next round. */
export function stopsWinSounds(event: SoundEvent): boolean {
	return event === "deal";
}

/**
 * Sounds the whole room hears at once. While the room's TV screen is open they
 * play on the TV only; each phone keeps its own sounds, such as "your turn".
 */
export const ROOM_WIDE_SOUNDS: readonly SoundEvent[] = [
	"countdown",
	"wordGuessed",
	"roundWon",
];

/** How often an open TV screen says so, and how long that counts. */
export const SCREEN_HEARTBEAT_MS = 30_000;
export const SCREEN_FRESH_MS = 75_000;

/** Whether a room's TV screen is open, from its last `screenSeenAt` (epoch ms). */
export function screenOpen(
	seenAt: number | null | undefined,
	now: number,
): boolean {
	return seenAt != null && now - seenAt < SCREEN_FRESH_MS;
}

/** Whether this screen plays `event`, given where it is and whether a TV is open. */
export function playsHere(
	event: SoundEvent,
	where: { onTv: boolean; tvOpen: boolean },
): boolean {
	const roomWide = ROOM_WIDE_SOUNDS.includes(event);
	if (where.onTv) return roomWide;
	return !(roomWide && where.tvOpen);
}

// ---------------------------------------------------------------------------
// The synced setting

export type SoundSetting = "on" | "off";

/** The Clerk `unsafeMetadata` key, next to `theme`. */
export const SOUND_METADATA_KEY = "sound";

export function isSoundSetting(value: unknown): value is SoundSetting {
	return value === "on" || value === "off";
}

/** A stored value, or "on" when there is none: sound is on by default. */
export function readSoundSetting(value: unknown): SoundSetting {
	return isSoundSetting(value) ? value : "on";
}

/**
 * Given the setting in Clerk metadata and the local one, the setting to apply,
 * or null when nothing changes. The account wins, as with the theme.
 */
export function reconcileSound(
	account: unknown,
	local: SoundSetting,
): SoundSetting | null {
	if (!isSoundSetting(account)) return null;
	return account === local ? null : account;
}

// ---------------------------------------------------------------------------
// Which change makes which sound

/**
 * What a screen knows about its game, reduced to the parts that make a sound.
 * Leave out what a game does not have. `deal` only needs to change when a hand
 * is dealt; the counters need to rise when their thing happens, and may drop
 * (an event log that forgot old entries, a rematch) without a sound.
 */
export type SoundState = {
	/** Changes when a new hand or round is dealt. */
	deal?: number | string;
	/** Rises when anyone plays a card (an event `seq` works). */
	plays?: number;
	/** Rises when anyone rolls the dice. */
	rolls?: number;
	/** True while it is this player's move. */
	myTurn?: boolean;
	/** Words scored so far; rises when one is guessed. */
	guessed?: number;
	/** Correct placements so far; rises with each one. */
	placed?: number;
	/** Rounds this player (or their team) has won; rises when they win one. */
	roundsWon?: number;
	/** True once the game is over and this player (or their team) won it. */
	won?: boolean;
};

function changed<T>(before: T | undefined, after: T | undefined): boolean {
	return before !== undefined && after !== undefined && before !== after;
}

function rose(before: number | undefined, after: number | undefined): boolean {
	return before !== undefined && after !== undefined && after > before;
}

/**
 * The sounds for the change from `before` to `after`. A first look at a game
 * (`before` null) makes no sound, so opening a page is silent. A deal hides
 * the plays it resets, and a game won hides the round that won it.
 */
export function soundCues(
	before: SoundState | null,
	after: SoundState,
): SoundEvent[] {
	if (!before) return [];
	const cues: SoundEvent[] = [];
	const dealt = changed(before.deal, after.deal);
	const gameWon = before.won === false && after.won === true;
	if (dealt) cues.push("deal");
	if (!dealt && rose(before.plays, after.plays)) cues.push("playCard");
	if (rose(before.rolls, after.rolls)) cues.push("diceRoll");
	if (rose(before.guessed, after.guessed)) cues.push("wordGuessed");
	if (rose(before.placed, after.placed)) cues.push("correctPlacement");
	if (!gameWon && rose(before.roundsWon, after.roundsWon)) {
		cues.push("roundWon");
	}
	if (gameWon) cues.push("gameWon");
	if (before.myTurn === false && after.myTurn === true && !gameWon) {
		cues.push("yourTurn");
	}
	return cues;
}

/** The countdown ticks once a second through a timer's last five seconds. */
export const COUNTDOWN_SECONDS = 5;

/**
 * How long from `now` until each countdown tick still to come before
 * `endsAt` (both epoch ms), soonest first. A tick already missed is skipped.
 */
export function countdownDelays(endsAt: number, now: number): number[] {
	const delays: number[] = [];
	for (let second = COUNTDOWN_SECONDS; second >= 1; second -= 1) {
		const delay = endsAt - second * 1000 - now;
		if (delay >= 0) delays.push(delay);
	}
	return delays;
}
