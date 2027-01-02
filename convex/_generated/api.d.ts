/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as accountPortal from "../accountPortal.js";
import type * as backgammon from "../backgammon.js";
import type * as beatTheClock from "../beatTheClock.js";
import type * as bluffDice from "../bluffDice.js";
import type * as cardGames from "../cardGames.js";
import type * as chess from "../chess.js";
import type * as connectFour from "../connectFour.js";
import type * as crons from "../crons.js";
import type * as diceGames from "../diceGames.js";
import type * as friends from "../friends.js";
import type * as guestRooms from "../guestRooms.js";
import type * as hitster from "../hitster.js";
import type * as http from "../http.js";
import type * as jobFailures from "../jobFailures.js";
import type * as lib_accountDeletion from "../lib/accountDeletion.js";
import type * as lib_accountExport from "../lib/accountExport.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_clerkWebhook from "../lib/clerkWebhook.js";
import type * as lib_codes from "../lib/codes.js";
import type * as lib_duel from "../lib/duel.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_gameSession from "../lib/gameSession.js";
import type * as lib_guestRooms from "../lib/guestRooms.js";
import type * as lib_hostedSession from "../lib/hostedSession.js";
import type * as lib_join from "../lib/join.js";
import type * as lib_liveQuiz from "../lib/liveQuiz.js";
import type * as lib_placement from "../lib/placement.js";
import type * as lib_playedGames from "../lib/playedGames.js";
import type * as lib_profiles from "../lib/profiles.js";
import type * as lib_push from "../lib/push.js";
import type * as lib_roomInvites from "../lib/roomInvites.js";
import type * as lib_sudokuDaily from "../lib/sudokuDaily.js";
import type * as lib_tableGames from "../lib/tableGames.js";
import type * as lib_tableSeats from "../lib/tableSeats.js";
import type * as lib_validators from "../lib/validators.js";
import type * as migrations from "../migrations.js";
import type * as profile from "../profile.js";
import type * as push from "../push.js";
import type * as quiz from "../quiz.js";
import type * as reactions from "../reactions.js";
import type * as sessions from "../sessions.js";
import type * as signalWords from "../signalWords.js";
import type * as sudoku from "../sudoku.js";
import type * as sudokuDaily from "../sudokuDaily.js";
import type * as sudokuSettings from "../sudokuSettings.js";
import type * as workbench from "../workbench.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  accountPortal: typeof accountPortal;
  backgammon: typeof backgammon;
  beatTheClock: typeof beatTheClock;
  bluffDice: typeof bluffDice;
  cardGames: typeof cardGames;
  chess: typeof chess;
  connectFour: typeof connectFour;
  crons: typeof crons;
  diceGames: typeof diceGames;
  friends: typeof friends;
  guestRooms: typeof guestRooms;
  hitster: typeof hitster;
  http: typeof http;
  jobFailures: typeof jobFailures;
  "lib/accountDeletion": typeof lib_accountDeletion;
  "lib/accountExport": typeof lib_accountExport;
  "lib/auth": typeof lib_auth;
  "lib/clerkWebhook": typeof lib_clerkWebhook;
  "lib/codes": typeof lib_codes;
  "lib/duel": typeof lib_duel;
  "lib/errors": typeof lib_errors;
  "lib/gameSession": typeof lib_gameSession;
  "lib/guestRooms": typeof lib_guestRooms;
  "lib/hostedSession": typeof lib_hostedSession;
  "lib/join": typeof lib_join;
  "lib/liveQuiz": typeof lib_liveQuiz;
  "lib/placement": typeof lib_placement;
  "lib/playedGames": typeof lib_playedGames;
  "lib/profiles": typeof lib_profiles;
  "lib/push": typeof lib_push;
  "lib/roomInvites": typeof lib_roomInvites;
  "lib/sudokuDaily": typeof lib_sudokuDaily;
  "lib/tableGames": typeof lib_tableGames;
  "lib/tableSeats": typeof lib_tableSeats;
  "lib/validators": typeof lib_validators;
  migrations: typeof migrations;
  profile: typeof profile;
  push: typeof push;
  quiz: typeof quiz;
  reactions: typeof reactions;
  sessions: typeof sessions;
  signalWords: typeof signalWords;
  sudoku: typeof sudoku;
  sudokuDaily: typeof sudokuDaily;
  sudokuSettings: typeof sudokuSettings;
  workbench: typeof workbench;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  migrations: import("@convex-dev/migrations/_generated/component.js").ComponentApi<"migrations">;
};
