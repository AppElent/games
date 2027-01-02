import {
	CHESS_COLORS,
	CHESS_OUTCOMES,
	CHESS_PHASES,
	CHESS_TIME_CONTROL_IDS,
} from "@arcadeclub/chess/enums";
import { AVATAR_MOTIFS, PLAYER_HUES } from "@arcadeclub/core/avatars";
import {
	BACKGAMMON_COLORS,
	BACKGAMMON_MOVE_TYPES,
	BACKGAMMON_PHASES,
} from "@arcadeclub/core/backgammon";
import {
	CLOCK_END_REASONS,
	CLOCK_NOTICES,
	CLOCK_PHASES,
	CLOCK_ROUND_OUTCOMES,
} from "@arcadeclub/core/beat-the-clock";
import { BLUFF_PHASES } from "@arcadeclub/core/bluff-dice";
import {
	CONNECT_FOUR_CELLS,
	CONNECT_FOUR_COLORS,
	CONNECT_FOUR_OUTCOMES,
	CONNECT_FOUR_PHASES,
} from "@arcadeclub/core/connect-four";
import { CONTENT_DRAFT_KINDS } from "@arcadeclub/core/content-drafts";
import { AUTH_POLICIES, GAME_TYPES, JOIN_MODES } from "@arcadeclub/core/games";
import {
	HITSTER_MODES,
	HITSTER_PHASES,
	HITSTER_PLAYBACK_MODES,
} from "@arcadeclub/core/hitster";
import { QUIZ_PHASES } from "@arcadeclub/core/quiz";
import { REACTION_EMOJI } from "@arcadeclub/core/reactions";
import {
	COMPLETED_REASONS,
	PARTICIPANT_ROLES,
	SESSION_STATUSES,
} from "@arcadeclub/core/sessions";
import {
	SIGNAL_CARD_ROLES,
	SIGNAL_PHASES,
	SIGNAL_TEAMS,
} from "@arcadeclub/core/signal-words";
import {
	SUDOKU_DIFFICULTIES,
	SUDOKU_SOURCES,
	SUDOKU_STATUSES,
	SUDOKU_VARIANTS,
} from "@arcadeclub/core/sudoku";
import { HINT_LEVELS } from "@arcadeclub/core/sudoku-hints";
import { CORNER_NOTE_LAYOUTS } from "@arcadeclub/core/sudoku-input";
import { TABLE_STATUSES } from "@arcadeclub/core/table-engine";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { literals } from "./lib/validators";

export const gameTypeValidator = literals(GAME_TYPES);

/** `SudokuInputSettings`, field by field; every field is required. */
export const sudokuInputSettingsFields = {
	tapCycle: v.object({
		corner: v.boolean(),
		center: v.boolean(),
		color: v.boolean(),
	}),
	cornerLayout: literals(CORNER_NOTE_LAYOUTS),
	hintsUpTo: literals(HINT_LEVELS),
	showHintLevel: v.boolean(),
};

export const sudokuInputSettingsValidator = v.object(sudokuInputSettingsFields);

export const avatarMotifValidator = literals(AVATAR_MOTIFS);

export const playerHueValidator = literals(PLAYER_HUES);

/**
 * Beat the Clock's state, field for field `ClockState` from core. Participant
 * ids are plain strings there, so they are here too.
 */
export const clockStateFields = {
	packId: v.string(),
	locale: v.string(),
	turnSeconds: v.number(),
	target: v.number(),
	teamCount: v.number(),
	phase: literals(CLOCK_PHASES),
	members: v.array(
		v.object({
			participantId: v.string(),
			team: v.number(),
			order: v.number(),
			pendingTeam: v.optional(v.number()),
		}),
	),
	pending: v.array(
		v.object({
			participantId: v.string(),
			team: v.number(),
			order: v.number(),
		}),
	),
	nextOrder: v.number(),
	left: v.array(v.string()),
	// Unset on games stored before it was kept.
	played: v.optional(v.array(v.string())),
	scores: v.array(v.number()),
	cursors: v.array(v.number()),
	round: v.number(),
	slot: v.number(),
	turnNumber: v.number(),
	// Never returned by a query: the deal order.
	deck: v.array(v.number()),
	used: v.array(v.number()),
	turn: v.optional(
		v.object({
			team: v.number(),
			describerId: v.string(),
			// Hidden from the guessing team until the turn ends.
			words: v.array(v.number()),
			ticks: v.array(v.boolean()),
			flags: v.array(v.string()),
			skipped: v.optional(v.boolean()),
			gain: v.optional(v.number()),
			confirmedBy: v.optional(v.string()),
			autoConfirmed: v.optional(v.boolean()),
			confirmedAt: v.optional(v.number()),
		}),
	),
	roundOutcome: literals(CLOCK_ROUND_OUTCOMES),
	deadline: v.optional(v.number()),
	paused: v.boolean(),
	pausedRemaining: v.optional(v.number()),
	notice: v.optional(
		v.object({
			kind: literals(CLOCK_NOTICES),
			team: v.number(),
			at: v.number(),
		}),
	),
	endReason: v.optional(literals(CLOCK_END_REASONS)),
	winners: v.array(v.number()),
	described: v.array(
		v.object({ participantId: v.string(), words: v.number() }),
	),
	packWillRepeat: v.boolean(),
};

export const contentDraftKindValidator = literals(CONTENT_DRAFT_KINDS);

const cardSeatValidator = v.object({
	/** Empty for computer players, who only have a `botIndex`. */
	participantId: v.optional(v.id("sessionParticipants")),
	/** Proves a human owns this seat. Never returned by a query. */
	secret: v.optional(v.string()),
	botIndex: v.optional(v.number()),
	/** The computer plays this seat: always for bots, on request for humans. */
	autopilot: v.boolean(),
});

const bluffPhaseValidator = literals(BLUFF_PHASES);

const bluffClaimValidator = v.object({
	quantity: v.number(),
	face: v.number(),
	byParticipantId: v.id("sessionParticipants"),
});

export const signalTeamValidator = literals(SIGNAL_TEAMS);

const signalRoleValidator = literals(SIGNAL_CARD_ROLES);

const signalPhaseValidator = literals(SIGNAL_PHASES);

const connectFourColorValidator = literals(CONNECT_FOUR_COLORS);

const connectFourCellValidator = literals(CONNECT_FOUR_CELLS);

const connectFourPhaseValidator = literals(CONNECT_FOUR_PHASES);

const connectFourOutcomeValidator = literals(CONNECT_FOUR_OUTCOMES);

export const joinModeValidator = literals(JOIN_MODES);

export const authPolicyValidator = literals(AUTH_POLICIES);

export const sessionStatusValidator = literals(SESSION_STATUSES);

const completedReasonValidator = literals(COMPLETED_REASONS);

const participantRoleValidator = literals(PARTICIPANT_ROLES);

const quizPhaseValidator = literals(QUIZ_PHASES);

export const quizQuestionValidator = v.object({
	id: v.string(),
	prompt: v.string(),
	choices: v.array(
		v.object({
			id: v.string(),
			label: v.string(),
		}),
	),
	correctChoiceIds: v.array(v.string()),
	durationSeconds: v.number(),
	points: v.number(),
});

const backgammonColorValidator = literals(BACKGAMMON_COLORS);

const backgammonPhaseValidator = literals(BACKGAMMON_PHASES);

const backgammonMoveTypeValidator = literals(BACKGAMMON_MOVE_TYPES);

const backgammonPointValidator = v.object({
	point: v.number(),
	color: v.optional(backgammonColorValidator),
	count: v.number(),
});

const backgammonCountersValidator = v.object({
	white: v.number(),
	black: v.number(),
});

/** Present only on a game played with the doubling cube (`@arcadeclub/core/backgammon-cube`). */
const backgammonCubeValidator = v.object({
	value: v.number(),
	owner: v.optional(backgammonColorValidator),
	offeredBy: v.optional(backgammonColorValidator),
	passedBy: v.optional(backgammonColorValidator),
	offeredAt: v.optional(v.number()),
});

export const sudokuDifficultyValidator = literals(SUDOKU_DIFFICULTIES);

export const sudokuSourceValidator = literals(SUDOKU_SOURCES);

const sudokuStatusValidator = literals(SUDOKU_STATUSES);

export const sudokuVariantValidator = literals(SUDOKU_VARIANTS);

export const sudokuCageValidator = v.object({
	sum: v.number(),
	cells: v.array(v.number()),
});

export const hitsterModeValidator = literals(HITSTER_MODES);

const hitsterPhaseValidator = literals(HITSTER_PHASES);

export const hitsterPlaybackModeValidator = literals(HITSTER_PLAYBACK_MODES);

const hitsterGuessValidator = v.object({
	participantId: v.id("sessionParticipants"),
	dropIndex: v.number(),
	artistGuess: v.optional(v.string()),
	titleGuess: v.optional(v.string()),
	yearGuess: v.optional(v.number()),
	submittedAt: v.number(),
});

/**
 * The gap the active player is considering before lock-in, for spectators.
 * It never scores: the bundle only shows it for its own turn and seat.
 * `turnStartedAt` is the turn's `roundStartedAt`: round numbers restart with
 * Play Again, so they cannot tell a rematch's turn from the last game's.
 */
const hitsterPreviewGapValidator = v.object({
	participantId: v.id("sessionParticipants"),
	turnStartedAt: v.number(),
	dropIndex: v.number(),
	updatedAt: v.number(),
});

const hitsterTimelineValidator = v.object({
	// Undefined participantId marks the shared cooperative timeline.
	participantId: v.optional(v.id("sessionParticipants")),
	cardIds: v.array(v.string()),
});

const hitsterTokensValidator = v.object({
	participantId: v.id("sessionParticipants"),
	tokens: v.number(),
});

const hitsterRecapValidator = v.object({
	roundNumber: v.number(),
	cardId: v.string(),
	activeParticipantId: v.id("sessionParticipants"),
	/** The host removed the active player before the reveal. */
	activeRemoved: v.optional(v.boolean()),
	placementCorrect: v.boolean(),
	artistCorrect: v.optional(v.boolean()),
	titleCorrect: v.optional(v.boolean()),
	yearCorrect: v.optional(v.boolean()),
	cardWonByParticipantId: v.optional(v.id("sessionParticipants")),
	cardWonByTeam: v.optional(v.boolean()),
	tokenChanges: v.array(
		v.object({
			participantId: v.optional(v.id("sessionParticipants")),
			delta: v.number(),
		}),
	),
	stealResults: v.array(
		v.object({
			participantId: v.id("sessionParticipants"),
			correct: v.boolean(),
			wonCard: v.boolean(),
		}),
	),
});

const chessColorValidator = literals(CHESS_COLORS);

const chessPhaseValidator = literals(CHESS_PHASES);

export const chessTimeControlValidator = literals(CHESS_TIME_CONTROL_IDS);

const chessOutcomeValidator = literals(CHESS_OUTCOMES);

export default defineSchema({
	gameSessions: defineTable({
		gameType: gameTypeValidator,
		status: sessionStatusValidator,
		joinMode: joinModeValidator,
		authPolicy: authPolicyValidator,
		title: v.string(),
		hostUserId: v.optional(v.string()),
		hostParticipantId: v.optional(v.id("sessionParticipants")),
		joinCode: v.optional(v.string()),
		shareToken: v.optional(v.string()),
		settings: v.optional(
			v.record(v.string(), v.union(v.string(), v.number(), v.boolean())),
		),
		startedAt: v.optional(v.number()),
		endedAt: v.optional(v.number()),
		completedReason: v.optional(completedReasonValidator),
		participantCount: v.optional(v.number()),
		winnerParticipantIds: v.optional(v.array(v.id("sessionParticipants"))),
		rematchOfSessionId: v.optional(v.id("gameSessions")),
		locked: v.optional(v.boolean()),
	})
		.index("by_joinCode", ["joinCode"])
		.index("by_shareToken", ["shareToken"]),

	sessionParticipants: defineTable({
		sessionId: v.id("gameSessions"),
		userId: v.optional(v.string()),
		guestId: v.optional(v.string()),
		displayName: v.string(),
		role: participantRoleValidator,
		seat: v.optional(v.string()),
		connected: v.boolean(),
		lastSeen: v.number(),
		kickedAt: v.optional(v.number()),
		// The player's avatar and hue, copied from `playerProfiles` (APP-1233).
		avatar: v.optional(avatarMotifValidator),
		hue: v.optional(playerHueValidator),
	})
		.index("by_session", ["sessionId"])
		.index("by_session_last_seen", ["sessionId", "lastSeen"])
		.index("by_session_user", ["sessionId", "userId"])
		.index("by_user", ["userId"])
		.index("by_guest", ["guestId"]),

	// A room a guest hosts without an account, for the guest limits
	// (designs/guest-hosting/APP-1285-data-model.md). The cap counts opened
	// rooms by `by_opened`; the sweep walks the built-in `by_creation_time`.
	guestRooms: defineTable({
		// The host's proof of their seat: never returned by a query.
		guestId: v.string(),
		sessionId: v.id("gameSessions"),
		// True for a room a guest opened, which the hourly cap counts; false
		// for a room handed to a guest or reopened, tracked only to idle out.
		opened: v.boolean(),
	})
		.index("by_guest_session", ["guestId", "sessionId"])
		.index("by_opened", ["opened"]),

	// A player's avatar and hue: an account's (`userId`) or a guest's
	// (`guestId`), never both (designs/profile/APP-1233-data-model.md).
	playerProfiles: defineTable({
		userId: v.optional(v.string()),
		// A guest's proof of their seats: never returned by a query.
		guestId: v.optional(v.string()),
		avatar: v.optional(avatarMotifValidator),
		hue: v.optional(playerHueValidator),
		updatedAt: v.number(),
		// Friends (APP-1233 part 2), accounts only. The code others enter to
		// send a request, made on first need; the name friends see, from the
		// player's client; whether friends see their daily times (absent = on).
		friendCode: v.optional(v.string()),
		displayName: v.optional(v.string()),
		shareDailyTimes: v.optional(v.boolean()),
	})
		.index("by_user", ["userId"])
		.index("by_guest", ["guestId"])
		.index("by_friend_code", ["friendCode"]),

	// One row per side of a friendship or a request: `outgoing` for who
	// sent it, `incoming` for who may accept it, `friends` on both once
	// accepted. Both rows change together.
	friendLinks: defineTable({
		userId: v.string(),
		otherUserId: v.string(),
		state: v.union(
			v.literal("outgoing"),
			v.literal("incoming"),
			v.literal("friends"),
		),
		since: v.number(),
	})
		.index("by_user_state", ["userId", "state"])
		.index("by_pair", ["userId", "otherUserId"])
		.index("by_other", ["otherUserId"]),

	// `userId` blocked `blockedUserId`: no friendship, requests or invites
	// either way. `liftingAt`: an unblock is still clearing old invites; the
	// block holds until it is done, and the list skips it (`by_user_lifting`
	// reads only rows without it). Blocking again meanwhile adds a fresh row.
	blocks: defineTable({
		userId: v.string(),
		blockedUserId: v.string(),
		createdAt: v.number(),
		liftingAt: v.optional(v.number()),
	})
		.index("by_pair", ["userId", "blockedUserId"])
		.index("by_user_lifting", ["userId", "liftingAt", "createdAt"])
		.index("by_blocked", ["blockedUserId"]),

	// A host's invite to a room. Dismissing hides it but keeps it, so the
	// host cannot send the same room again. Deleted when the room ends, and
	// after `INVITE_RETENTION_MS` in a room that never does.
	roomInvites: defineTable({
		sessionId: v.id("gameSessions"),
		fromUserId: v.string(),
		toUserId: v.string(),
		createdAt: v.number(),
		dismissedAt: v.optional(v.number()),
	})
		.index("by_to_open", ["toUserId", "dismissedAt", "createdAt"])
		.index("by_from_time", ["fromUserId", "createdAt"])
		.index("by_session_to", ["sessionId", "toUserId"])
		.index("by_pair", ["fromUserId", "toUserId"]),

	// One row per account per finished game it played with another account
	// (APP-2153), written when the game ends, so recent players read the
	// latest finishes first. Play again keeps the row: the rematch's finish
	// replaces it.
	playedGames: defineTable({
		userId: v.string(),
		sessionId: v.id("gameSessions"),
		// The account's own seat in that game.
		seatId: v.id("sessionParticipants"),
		// Every seat that played it (`playedSeats`), the account's own too.
		players: v.array(v.id("sessionParticipants")),
		endedAt: v.number(),
	})
		.index("by_user_ended", ["userId", "endedAt"])
		.index("by_session", ["sessionId"]),

	// One row per friend code entered, for the hourly limit; pruned after a day.
	friendCodeTries: defineTable({
		userId: v.string(),
		at: v.number(),
	}).index("by_user_at", ["userId", "at"]),

	// One row per invite a host sent, for the hourly limit; pruned after a
	// day. Apart from `roomInvites`, so dismissing an invite frees no quota.
	inviteSends: defineTable({
		userId: v.string(),
		at: v.number(),
	}).index("by_user_at", ["userId", "at"]),

	// Push notifications (APP-1238, designs/notifications/APP-1238-data-model.md).
	// One row per phone install an account allowed notifications on: its
	// Expo push token, its language, and the release key the server handed
	// the phone for this registration, which alone proves a signed-out
	// phone's release (`push.releaseDevice`). `sessionId` is the Clerk
	// session the phone registered under (APP-2328): when Clerk ends it
	// anywhere, `POST /clerk/webhook` forgets the row. Absent on rows from
	// builds before that.
	pushTokens: defineTable({
		userId: v.string(),
		token: v.string(),
		platform: v.union(v.literal("ios"), v.literal("android")),
		locale: v.union(v.literal("en"), v.literal("nl")),
		releaseKey: v.string(),
		sessionId: v.optional(v.string()),
		updatedAt: v.number(),
	})
		.index("by_user", ["userId"])
		.index("by_token", ["token"]),

	// A Clerk session that just ended (APP-2347): its phone can still call
	// `push.registerDevice` while its last Convex token lives, after the
	// webhook already forgot it, so nothing registers under it until `until`.
	// `push.sweepEndedSession` deletes the row then.
	pushEndedSessions: defineTable({
		userId: v.string(),
		sessionId: v.string(),
		until: v.number(),
	}).index("by_user_session", ["userId", "sessionId"]),

	// An account's switches, one per event; absent (no row, or no field) is on.
	pushSettings: defineTable({
		userId: v.string(),
		turn: v.optional(v.boolean()),
		roomJoin: v.optional(v.boolean()),
		invite: v.optional(v.boolean()),
		friendRequest: v.optional(v.boolean()),
		updatedAt: v.number(),
	}).index("by_user", ["userId"]),

	// The last turn or join push an account got for one session, for the
	// 10-minute limit (`PUSH_REPEAT_MS`). Pruned a day after it was sent.
	pushSends: defineTable({
		userId: v.string(),
		sessionId: v.id("gameSessions"),
		event: v.union(v.literal("turn"), v.literal("roomJoin")),
		at: v.number(),
	})
		.index("by_user_session_event", ["userId", "sessionId", "event"])
		.index("by_user_at", ["userId", "at"]),

	contentDrafts: defineTable({
		ownerUserId: v.string(),
		gameType: gameTypeValidator,
		kind: contentDraftKindValidator,
		title: v.string(),
		// JSON-encoded draft payload; validated before approval.
		payload: v.string(),
		status: v.union(
			v.literal("draft"),
			v.literal("approved"),
			v.literal("rejected"),
		),
		validationErrors: v.array(v.string()),
		reviewedAt: v.optional(v.number()),
	}).index("by_owner", ["ownerUserId"]),

	quizSets: defineTable({
		ownerUserId: v.optional(v.string()),
		title: v.string(),
		description: v.optional(v.string()),
		questions: v.array(quizQuestionValidator),
		isSample: v.boolean(),
	}).index("by_owner", ["ownerUserId"]),

	liveQuizStates: defineTable({
		sessionId: v.id("gameSessions"),
		quizSetId: v.optional(v.id("quizSets")),
		phase: quizPhaseValidator,
		currentQuestionIndex: v.number(),
		questionStartedAt: v.optional(v.number()),
		showCorrectAnswer: v.boolean(),
		// Who answered, set as the quiz ends; unset on quizzes from before it.
		players: v.optional(v.array(v.id("sessionParticipants"))),
		// Keep profile reads independent of the number of questions.
		standings: v.optional(
			v.array(
				v.object({
					participantId: v.id("sessionParticipants"),
					score: v.number(),
				}),
			),
		),
	}).index("by_session", ["sessionId"]),

	liveQuizAnswers: defineTable({
		sessionId: v.id("gameSessions"),
		participantId: v.id("sessionParticipants"),
		questionId: v.string(),
		selectedChoiceIds: v.array(v.string()),
		correct: v.boolean(),
		score: v.number(),
		answeredAt: v.number(),
	})
		.index("by_session", ["sessionId"])
		.index("by_participant", ["participantId"]),

	backgammonGameStates: defineTable({
		sessionId: v.id("gameSessions"),
		phase: backgammonPhaseValidator,
		whiteParticipantId: v.optional(v.id("sessionParticipants")),
		blackParticipantId: v.optional(v.id("sessionParticipants")),
		activeColor: backgammonColorValidator,
		points: v.array(backgammonPointValidator),
		bar: backgammonCountersValidator,
		off: backgammonCountersValidator,
		dice: v.array(v.number()),
		usedDice: v.array(v.number()),
		cube: v.optional(backgammonCubeValidator),
		winnerParticipantId: v.optional(v.id("sessionParticipants")),
		createdAt: v.number(),
		updatedAt: v.number(),
	}).index("by_session", ["sessionId"]),

	sudokuStates: defineTable({
		sessionId: v.id("gameSessions"),
		difficulty: v.optional(sudokuDifficultyValidator),
		source: sudokuSourceValidator,
		status: sudokuStatusValidator,
		// Absent variant = classic (pre-variant rows).
		variant: v.optional(sudokuVariantValidator),
		// Killer only: cages partitioning the board.
		cages: v.optional(v.array(sudokuCageValidator)),
		// Binary only: board side length (grids are size*size chars).
		size: v.optional(v.number()),
		// 81-char strings, "0" = empty (size*size chars for binary)
		givens: v.string(),
		digits: v.string(),
		solution: v.optional(v.string()),
		// bitmask per cell, bit 0 = digit 1
		cornerNotes: v.array(v.number()),
		centerNotes: v.array(v.number()),
		colors: v.array(v.number()),
		autoCleanup: v.boolean(),
		elapsedSeconds: v.number(),
		// The daily (YYYY-MM-DD) a guest started this board as; absent on an
		// account's daily, a replay and any other puzzle. The guest claim
		// leaves such a board to the daily's own transfer.
		guestDaily: v.optional(v.string()),
		// Mistakes and hints so far, counted on a daily's board only.
		mistakes: v.optional(v.number()),
		hints: v.optional(v.number()),
		lastResumedAt: v.optional(v.number()),
		createdAt: v.number(),
		updatedAt: v.number(),
	}).index("by_session", ["sessionId"]),

	// A signed-in player's Sudoku input settings, one row per account, so they
	// follow the player to every device (APP-2196). Shape: `SudokuInputSettings`
	// in packages/core/src/sudoku-input.ts.
	sudokuInputSettings: defineTable({
		userId: v.string(),
		...sudokuInputSettingsFields,
		// Raised by each saved change, and first set to the creation time, so a
		// row made again after a deletion never reuses an old revision. A device
		// sends the revision its change was made on, so a change made before
		// another device's, such as an offline one or a replay after a lost
		// answer, does not replace it.
		revision: v.number(),
		// The device's token for the claim or change saved last (none from a
		// claim by a build before APP-2341), so a device whose answer was lost
		// knows the claim or change was its own.
		token: v.optional(v.string()),
		updatedAt: v.number(),
	}).index("by_user", ["userId"]),

	// A signed-in player's daily Sudokus: one row per date, from the moment
	// they start it. The first solve stands (docs/contracts/sudoku-daily.md).
	sudokuDailyResults: defineTable({
		userId: v.string(),
		// The daily's calendar date, YYYY-MM-DD; unique per player.
		date: v.string(),
		// The session holding the board; absent when a guest's solve was
		// merged and its board stayed on the device.
		sessionId: v.optional(v.id("gameSessions")),
		startedAt: v.number(),
		// The first solve; absent while the daily is in progress.
		solvedAt: v.optional(v.number()),
		seconds: v.optional(v.number()),
		mistakes: v.optional(v.number()),
		hints: v.optional(v.number()),
		// Solved on `date` itself, by the player's clock: only these build a streak.
		counted: v.boolean(),
		// On counted rows: the streak reached on this date.
		streak: v.optional(v.number()),
		// When the solve came from a guest's device at sign-in.
		mergedAt: v.optional(v.number()),
		// On merged rows: the time of a solve the server checked, either one the
		// merged guest solve replaced or the first one after the merge.
		// Friends' times compare it (APP-1233).
		checkedSeconds: v.optional(v.number()),
		updatedAt: v.number(),
	})
		.index("by_user_date", ["userId", "date"])
		.index("by_user_streak", ["userId", "streak"])
		.index("by_session", ["sessionId"]),

	hitsterGameStates: defineTable({
		sessionId: v.id("gameSessions"),
		mode: hitsterModeValidator,
		packId: v.string(),
		targetCards: v.number(),
		turnTimerSeconds: v.optional(v.number()),
		playbackMode: hitsterPlaybackModeValidator,
		phase: hitsterPhaseValidator,
		deck: v.array(v.string()),
		roundNumber: v.number(),
		currentCardId: v.optional(v.string()),
		roundStartedAt: v.optional(v.number()),
		turnOrder: v.array(v.id("sessionParticipants")),
		activeIndex: v.number(),
		timelines: v.array(hitsterTimelineValidator),
		tokens: v.array(hitsterTokensValidator),
		coopTokens: v.optional(v.number()),
		pendingGuess: v.optional(hitsterGuessValidator),
		previewGap: v.optional(hitsterPreviewGapValidator),
		stealClaims: v.array(hitsterGuessValidator),
		lastRecap: v.optional(hitsterRecapValidator),
		coopResult: v.optional(v.union(v.literal("won"), v.literal("lost"))),
		winnerParticipantId: v.optional(v.id("sessionParticipants")),
		createdAt: v.number(),
		updatedAt: v.number(),
	}).index("by_session", ["sessionId"]),

	chessGameStates: defineTable({
		sessionId: v.id("gameSessions"),
		phase: chessPhaseValidator,
		whiteParticipantId: v.optional(v.id("sessionParticipants")),
		blackParticipantId: v.optional(v.id("sessionParticipants")),
		fen: v.string(),
		sanHistory: v.array(v.string()),
		activeColor: chessColorValidator,
		timeControl: chessTimeControlValidator,
		remainingWhiteMs: v.optional(v.number()),
		remainingBlackMs: v.optional(v.number()),
		turnStartedAt: v.optional(v.number()),
		drawOfferBy: v.optional(chessColorValidator),
		resultOutcome: v.optional(chessOutcomeValidator),
		resultWinner: v.optional(chessColorValidator),
		winnerParticipantId: v.optional(v.id("sessionParticipants")),
		createdAt: v.number(),
		updatedAt: v.number(),
	}).index("by_session", ["sessionId"]),

	connectFourStates: defineTable({
		sessionId: v.id("gameSessions"),
		phase: connectFourPhaseValidator,
		redParticipantId: v.optional(v.id("sessionParticipants")),
		yellowParticipantId: v.optional(v.id("sessionParticipants")),
		board: v.array(connectFourCellValidator),
		activeColor: connectFourColorValidator,
		resultOutcome: v.optional(connectFourOutcomeValidator),
		resultWinner: v.optional(connectFourColorValidator),
		winnerParticipantId: v.optional(v.id("sessionParticipants")),
		createdAt: v.number(),
		updatedAt: v.number(),
	}).index("by_session", ["sessionId"]),

	beatTheClockStates: defineTable({
		sessionId: v.id("gameSessions"),
		...clockStateFields,
		createdAt: v.number(),
		updatedAt: v.number(),
	}).index("by_session", ["sessionId"]),

	// Party-room reactions (APP-1234): short-lived, deleted after an hour.
	sessionReactions: defineTable({
		sessionId: v.id("gameSessions"),
		participantId: v.id("sessionParticipants"),
		emoji: literals(REACTION_EMOJI),
		sentAt: v.number(),
	})
		.index("by_session", ["sessionId", "sentAt"])
		.index("by_participant", ["participantId", "sentAt"])
		.index("by_sentAt", ["sentAt"]),

	signalWordsStates: defineTable({
		sessionId: v.id("gameSessions"),
		phase: signalPhaseValidator,
		words: v.array(v.string()),
		// Hidden key — only ever returned through the clue-giver query.
		assignments: v.array(signalRoleValidator),
		revealed: v.array(v.boolean()),
		startingTeam: signalTeamValidator,
		currentTeam: signalTeamValidator,
		clueWord: v.optional(v.string()),
		clueCount: v.optional(v.number()),
		guessesLeft: v.optional(v.number()),
		winnerTeam: v.optional(signalTeamValidator),
		trapHitBy: v.optional(signalTeamValidator),
		createdAt: v.number(),
		updatedAt: v.number(),
	}).index("by_session", ["sessionId"]),

	cardGameStates: defineTable({
		sessionId: v.id("gameSessions"),
		// Every table game's table: card and dice games alike (ADR 0003). A key
		// of CARD_GAMES or DICE_GAMES, checked in code so a new game is config only.
		gameId: v.string(),
		options: v.array(v.string()),
		seats: v.array(cardSeatValidator),
		status: literals(TABLE_STATUSES),
		// Engine state, including every hand and the dice seed: read it only
		// through the engine's view.
		// Its shape belongs to the rule family, so Convex cannot validate it here.
		game: v.optional(v.any()),
		version: v.number(),
		createdAt: v.number(),
		updatedAt: v.number(),
	}).index("by_session", ["sessionId"]),

	bluffDiceStates: defineTable({
		sessionId: v.id("gameSessions"),
		phase: bluffPhaseValidator,
		turnOrder: v.array(v.id("sessionParticipants")),
		// Private hands — only ever returned through getMyDice.
		hands: v.array(
			v.object({
				participantId: v.id("sessionParticipants"),
				values: v.array(v.number()),
			}),
		),
		activeIndex: v.number(),
		roundNumber: v.number(),
		claimHistory: v.array(bluffClaimValidator),
		lastReveal: v.optional(
			v.object({
				claim: bluffClaimValidator,
				challengerParticipantId: v.id("sessionParticipants"),
				actualCount: v.number(),
				loserParticipantId: v.id("sessionParticipants"),
				hands: v.array(
					v.object({
						participantId: v.id("sessionParticipants"),
						values: v.array(v.number()),
					}),
				),
			}),
		),
		winnerParticipantId: v.optional(v.id("sessionParticipants")),
		createdAt: v.number(),
		updatedAt: v.number(),
	}).index("by_session", ["sessionId"]),

	backgammonMoves: defineTable({
		sessionId: v.id("gameSessions"),
		participantId: v.id("sessionParticipants"),
		moveType: backgammonMoveTypeValidator,
		color: backgammonColorValidator,
		from: v.optional(v.union(v.number(), v.literal("bar"))),
		to: v.optional(v.union(v.number(), v.literal("off"))),
		dice: v.array(v.number()),
		// The stake a double offers, on `double` rows.
		cubeValue: v.optional(v.number()),
		createdAt: v.number(),
	}).index("by_session", ["sessionId"]),

	// convex/jobFailures.ts (APP-1032): how far `report` has read
	// `_scheduled_functions`, one row.
	jobFailureCursor: defineTable({
		scannedThrough: v.number(),
		// The first run's time: an older failure is not sent.
		reportFailedAfter: v.number(),
	}),
	// Scheduled jobs that had not succeeded when `report` read them; each stays
	// until it succeeds or its failure reaches Sentry.
	jobFailureWatch: defineTable({ jobId: v.id("_scheduled_functions") }),
});
