import type { Messages } from "../en";
import { auth } from "./auth";
import { catalog } from "./catalog";
import { common } from "./common";
import { backgammon } from "./games/backgammon";
import { beatTheClock } from "./games/beatTheClock";
import { bluffDice } from "./games/bluffDice";
import { cards } from "./games/cards";
import { chess } from "./games/chess";
import { connectFour } from "./games/connectFour";
import { dice } from "./games/dice";
import { hitster } from "./games/hitster";
import { quiz } from "./games/quiz";
import { signalWords } from "./games/signalWords";
import { squadSurge } from "./games/squadSurge";
import { sudoku } from "./games/sudoku";
import { wordLinks } from "./games/wordLinks";
import { party } from "./party";
import { play } from "./play";
import { privacy } from "./privacy";
import { profile } from "./profile";
import { serverErrors } from "./serverErrors";
import { whatsNew } from "./whatsNew";

export const nl = {
	common,
	catalog,
	auth,
	play,
	party,
	profile,
	privacy,
	serverErrors,
	whatsNew,
	games: {
		quiz,
		backgammon,
		beatTheClock,
		sudoku,
		chess,
		connectFour,
		hitster,
		wordLinks,
		signalWords,
		bluffDice,
		squadSurge,
		cards,
		dice,
	},
} satisfies Messages;
