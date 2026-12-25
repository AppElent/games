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

/** The sounds that may still ring when the next round starts. */
export const WIN_SOUNDS: readonly SoundEvent[] = ["roundWon", "gameWon"];

/**
 * Whether one change's sounds cut a ringing win short. Anything that starts
 * play again (a deal, a roll, a turn, a timer) does, so a win never runs into
 * the next round; a win itself, or an error, does not.
 */
export function stopsWinSounds(events: readonly SoundEvent[]): boolean {
	return events.some(
		(event) => !WIN_SOUNDS.includes(event) && event !== "error",
	);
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
	/** The round last dealt (0 before the first deal); rises with each deal. */
	deal?: number;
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

function rose(before: number | undefined, after: number | undefined): boolean {
	return before !== undefined && after !== undefined && after > before;
}

/**
 * The sounds for the change from `before` to `after`. A first look at a game
 * (`before` null) makes no sound, so opening a page is silent. A deal hides
 * the plays it resets, and a game won hides the round, word or placement that
 * won it.
 */
export function soundCues(
	before: SoundState | null,
	after: SoundState,
): SoundEvent[] {
	if (!before) return [];
	const cues: SoundEvent[] = [];
	const dealt = rose(before.deal, after.deal);
	const gameWon = before.won === false && after.won === true;
	if (dealt) cues.push("deal");
	if (!dealt && rose(before.plays, after.plays)) cues.push("playCard");
	if (rose(before.rolls, after.rolls)) cues.push("diceRoll");
	if (!gameWon && rose(before.guessed, after.guessed)) {
		cues.push("wordGuessed");
	}
	if (!gameWon && rose(before.placed, after.placed)) {
		cues.push("correctPlacement");
	}
	if (!gameWon && rose(before.roundsWon, after.roundsWon)) {
		cues.push("roundWon");
	}
	if (gameWon) cues.push("gameWon");
	if (before.myTurn === false && after.myTurn === true && !gameWon) {
		cues.push("yourTurn");
	}
	return cues;
}

/**
 * True when a game stops being won, as when a rematch opens: a win sound
 * still ringing stops, even though the change itself makes no sound.
 */
export function leavesWin(
	before: SoundState | null | undefined,
	after: SoundState,
): boolean {
	return before?.won === true && after.won !== true;
}

/** The countdown ticks once a second through a timer's last five seconds. */
export const COUNTDOWN_SECONDS = 5;

/** How late a countdown tick may still sound; later ones are skipped. */
export const COUNTDOWN_LATE_MS = 400;

/** How often a countdown reads the clock: well inside `COUNTDOWN_LATE_MS`. */
export const COUNTDOWN_POLL_MS = 100;

/**
 * The countdown tick due at `now` (seconds left, 5 to 1), or null. A clock
 * read every `COUNTDOWN_POLL_MS` follows a server clock that corrects itself
 * mid-countdown. `last` is the tick already played: ticks only count down, so
 * a clock set back never repeats one, and a tick more than
 * `COUNTDOWN_LATE_MS` late (a tab or app that slept) is skipped.
 */
export function dueTick(
	endsAt: number,
	now: number,
	last: number | null,
): number | null {
	for (let second = COUNTDOWN_SECONDS; second >= 1; second -= 1) {
		const at = endsAt - second * 1000;
		const due = now >= at && now - at <= COUNTDOWN_LATE_MS;
		if (due && (last === null || second < last)) return second;
	}
	return null;
}
