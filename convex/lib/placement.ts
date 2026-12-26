import {
	familyRules,
	getCardGame,
	isCardGameId,
	viewCardGame,
} from "@arcadeclub/core/cards/engine";
import { teamsOf } from "@arcadeclub/core/cards/tricks";
import {
	getDiceGame,
	isDiceGameId,
	viewDiceGame,
} from "@arcadeclub/core/dice/engine";
import type { Doc } from "../_generated/dataModel";

export type Placement = { position: number; count: number };

/** Competition ranking: two joint firsts leave the next player third. */
export function placement(
	scores: readonly number[],
	index: number,
): Placement | null {
	const mine = scores[index];
	if (mine === undefined || scores.length < 2) return null;
	return {
		position: 1 + scores.filter((score) => score > mine).length,
		count: scores.length,
	};
}

/** Higher is better here, even for games scored in penalty points. */
export function tablePlacement(
	table: Doc<"cardGameStates">,
	id: string,
	kept: Set<string>,
): Placement | null {
	const { gameId, options, seats } = table;
	const scores = tableScores(table);
	if (scores.length !== seats.length) return null;
	// Opposite partners share one row in the final standings.
	const rules = isCardGameId(gameId)
		? familyRules(getCardGame(gameId), options, seats.length, "tricks")
		: null;
	const teams = rules
		? teamsOf(rules, seats.length)
		: seats.map((_, seat) => seat);
	const totals = new Map<number, number>();
	const mine = seats.findIndex((seat) => seat.participantId === id);
	for (const [index, seat] of seats.entries()) {
		if (!seat.participantId || kept.has(seat.participantId))
			totals.set(teams[index], scores[index]);
	}
	return placement(
		[...totals.values()],
		[...totals.keys()].indexOf(teams[mine]),
	);
}
function tableScores({
	gameId,
	game,
	options,
	seats,
}: Doc<"cardGameStates">): number[] {
	if (!game || seats.length < 3) return [];
	if (isDiceGameId(gameId)) {
		const view = viewDiceGame(getDiceGame(gameId), options, game, null);
		switch (view.family) {
			case "scoresheet":
				return view.sheets.map((sheet) => sheet.total);
			case "pushluck":
				return view.scores;
			case "bidding":
				return view.outIn.map((round, seat) =>
					view.winners.includes(seat) ? Infinity : (round ?? Infinity),
				);
			case "mexen":
				return view.penalties.map((penalty, seat) => {
					const out = view.eliminated.indexOf(seat);
					return out < 0
						? -penalty
						: out - view.eliminated.length - Math.max(...view.penalties);
				});
		}
	}
	if (!isCardGameId(gameId)) return [];
	const definition = getCardGame(gameId);
	const view = viewCardGame(definition, options, game, null);
	switch (view.family) {
		case "shedding":
			return view.handCounts.map((count) => -count);
		case "rummy":
			return view.totals.map((total) => -total);
		case "bank":
		case "gin":
			return view.totals;
		case "tricks": {
			const rules = familyRules(definition, options, seats.length, "tricks");
			return rules?.highWins ? view.totals : view.totals.map((total) => -total);
		}
	}
}
