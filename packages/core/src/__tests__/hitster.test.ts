import { describe, expect, it } from "vitest";
import {
	applyHitsterTokenDelta,
	evaluateHitsterRound,
	getHitsterCoopOutcome,
	getHitsterStealResult,
	HITSTER_MODES,
	type HitsterMode,
	hitsterWatchedGap,
	matchesHitsterArtist,
	matchesHitsterTitle,
	normalizeHitsterAnswer,
	resolveHitsterSteals,
	validateHitsterPlacement,
} from "../hitster";
import {
	getAppleMusicTrackUrl,
	getHitsterCard,
	getPlayableHitsterCards,
	getSpotifyTrackUrl,
	listHitsterPacks,
} from "../hitster-packs";
import { shuffle } from "../random";

const allCorrect = {
	placementCorrect: true,
	artistCorrect: true,
	titleCorrect: true,
	yearCorrect: true,
};

describe("placement validation", () => {
	const years = [1965, 1978, 1991, 2004];

	it("accepts a drop between the right neighbours", () => {
		expect(validateHitsterPlacement(years, 0, 1956)).toBe(true);
		expect(validateHitsterPlacement(years, 2, 1983)).toBe(true);
		expect(validateHitsterPlacement(years, 4, 2019)).toBe(true);
	});

	it("rejects a drop in the wrong slot", () => {
		expect(validateHitsterPlacement(years, 0, 1970)).toBe(false);
		expect(validateHitsterPlacement(years, 4, 1960)).toBe(false);
		expect(validateHitsterPlacement(years, 1, 2000)).toBe(false);
	});

	it("rejects out-of-range drop indexes", () => {
		expect(validateHitsterPlacement(years, -1, 1950)).toBe(false);
		expect(validateHitsterPlacement(years, 5, 2020)).toBe(false);
	});

	it("accepts same-year placements on either side", () => {
		expect(validateHitsterPlacement([1991], 0, 1991)).toBe(true);
		expect(validateHitsterPlacement([1991], 1, 1991)).toBe(true);
		expect(validateHitsterPlacement([1983, 1983], 1, 1983)).toBe(true);
	});

	it("accepts any drop on an empty timeline", () => {
		expect(validateHitsterPlacement([], 0, 1999)).toBe(true);
	});
});

describe("answer matching", () => {
	it("normalizes case, punctuation and diacritics", () => {
		expect(normalizeHitsterAnswer("Beyoncé!")).toBe("beyonce");
		expect(matchesHitsterTitle("stayin alive", "Stayin' Alive")).toBe(true);
		expect(matchesHitsterArtist("celine dion", ["Céline Dion"])).toBe(true);
	});

	it("accepts titles without the parenthetical part", () => {
		expect(
			matchesHitsterTitle("sweet dreams", "Sweet Dreams (Are Made of This)"),
		).toBe(true);
	});

	it("rejects wrong or empty answers", () => {
		expect(matchesHitsterTitle("", "Vogue")).toBe(false);
		expect(matchesHitsterTitle("Like a Prayer", "Vogue")).toBe(false);
		expect(matchesHitsterArtist("Prince", ["Madonna"])).toBe(false);
	});
});

describe("mode-specific scoring", () => {
	it("instant party only needs placement", () => {
		expect(
			evaluateHitsterRound("instant", {
				...allCorrect,
				artistCorrect: false,
				titleCorrect: false,
				yearCorrect: false,
			}),
		).toEqual({ cardWon: true, tokenDelta: 0 });
	});

	it("original wins on placement and earns a bonus token for artist+title", () => {
		expect(evaluateHitsterRound("original", allCorrect)).toEqual({
			cardWon: true,
			tokenDelta: 1,
		});
		expect(
			evaluateHitsterRound("original", {
				...allCorrect,
				placementCorrect: false,
			}),
		).toEqual({ cardWon: false, tokenDelta: 1 });
		expect(
			evaluateHitsterRound("original", { ...allCorrect, titleCorrect: false }),
		).toEqual({ cardWon: true, tokenDelta: 0 });
	});

	it("pro requires placement plus artist and title, and earns nothing", () => {
		expect(evaluateHitsterRound("pro", allCorrect)).toEqual({
			cardWon: true,
			tokenDelta: 0,
		});
		expect(
			evaluateHitsterRound("pro", { ...allCorrect, artistCorrect: false }),
		).toEqual({ cardWon: false, tokenDelta: 0 });
	});

	it("expert additionally requires the exact year", () => {
		expect(evaluateHitsterRound("expert", allCorrect)).toEqual({
			cardWon: true,
			tokenDelta: 0,
		});
		expect(
			evaluateHitsterRound("expert", { ...allCorrect, yearCorrect: false }),
		).toEqual({ cardWon: false, tokenDelta: 0 });
	});
});

describe("token cap", () => {
	it("clamps to the cap and never below zero", () => {
		expect(applyHitsterTokenDelta(5, 1, 5)).toBe(5);
		expect(applyHitsterTokenDelta(4, 1, 5)).toBe(5);
		expect(applyHitsterTokenDelta(0, -1, 5)).toBe(0);
		expect(applyHitsterTokenDelta(2, -1, 5)).toBe(1);
	});
});

describe("steal claims", () => {
	it("only apply when the active player missed", () => {
		const judged = resolveHitsterSteals(
			"original",
			true,
			[{ participantId: "p2", submittedAt: 1, flags: allCorrect }],
			(claim) => claim.flags,
		);
		expect(
			judged.map((steal) => [
				steal.correct,
				steal.wonCard,
				getHitsterStealResult(steal, true),
			]),
		).toEqual([[true, false, "activeRight"]]);
	});

	it("earliest qualifying claim wins", () => {
		const judged = resolveHitsterSteals(
			"original",
			false,
			[
				{
					participantId: "late",
					submittedAt: 20,
					flags: allCorrect,
				},
				{
					participantId: "wrong",
					submittedAt: 5,
					flags: { ...allCorrect, placementCorrect: false },
				},
				{ participantId: "early", submittedAt: 10, flags: allCorrect },
			],
			(claim) => claim.flags,
		);
		expect(
			judged.map((steal) => [
				steal.claim.participantId,
				steal.correct,
				steal.wonCard,
				getHitsterStealResult(steal, false),
			]),
		).toEqual([
			["wrong", false, false, "missed"],
			["early", true, true, "won"],
			["late", true, false, "beaten"],
		]);
	});

	it("names why a correct steal lost: the active player, or an earlier steal", () => {
		const correctLoss = { correct: true, wonCard: false };
		expect(getHitsterStealResult(correctLoss, true)).toBe("activeRight");
		expect(getHitsterStealResult(correctLoss, false)).toBe("beaten");
		expect(getHitsterStealResult({ correct: true, wonCard: true }, false)).toBe(
			"won",
		);
		expect(
			getHitsterStealResult({ correct: false, wonCard: false }, true),
		).toBe("missed");
	});

	it("pro steals require artist and title, expert also the year", () => {
		const placementOnly = {
			...allCorrect,
			artistCorrect: false,
			titleCorrect: false,
			yearCorrect: false,
		};
		const wins = (mode: HitsterMode, flags: typeof allCorrect) =>
			resolveHitsterSteals(
				mode,
				false,
				[{ submittedAt: 1, flags }],
				(claim) => claim.flags,
			)[0].wonCard;
		expect(wins("original", placementOnly)).toBe(true);
		expect(wins("pro", placementOnly)).toBe(false);
		expect(wins("pro", allCorrect)).toBe(true);
		expect(wins("expert", { ...allCorrect, yearCorrect: false })).toBe(false);
		expect(wins("expert", allCorrect)).toBe(true);
		expect(wins("coop", allCorrect)).toBe(false);
	});
});

describe("cooperative outcome", () => {
	it("wins at the target card count", () => {
		expect(
			getHitsterCoopOutcome({
				cardsOnTimeline: 10,
				tokens: 2,
				targetCards: 10,
			}),
		).toBe("won");
	});

	it("loses when tokens run out before the target", () => {
		expect(
			getHitsterCoopOutcome({ cardsOnTimeline: 6, tokens: 0, targetCards: 10 }),
		).toBe("lost");
	});

	it("continues otherwise", () => {
		expect(
			getHitsterCoopOutcome({ cardsOnTimeline: 6, tokens: 3, targetCards: 10 }),
		).toBe("ongoing");
	});
});

describe("packs", () => {
	it("ships at least 9 packs with 150+ playable cards each", () => {
		const packs = listHitsterPacks();
		expect(packs.length).toBeGreaterThanOrEqual(9);
		for (const pack of packs) {
			expect(pack.cards.length).toBeGreaterThanOrEqual(150);
			expect(getPlayableHitsterCards(pack.id, "hostDevice").length).toBe(
				pack.cards.length,
			);
		}
	});

	it("has unique card ids and valid years", () => {
		const seen = new Set<string>();
		for (const pack of listHitsterPacks()) {
			for (const card of pack.cards) {
				expect(seen.has(card.id)).toBe(false);
				seen.add(card.id);
				expect(card.releaseYear).toBeGreaterThanOrEqual(1950);
				expect(card.releaseYear).toBeLessThanOrEqual(2026);
			}
		}
	});

	it("gives every card an exact recording and track id, without duplicates in a pack", () => {
		for (const pack of listHitsterPacks()) {
			for (const card of pack.cards) {
				expect(card.isrc, card.id).toMatch(/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/);
				expect(getSpotifyTrackUrl(card), card.id).toMatch(
					/^https:\/\/open\.spotify\.com\/track\/[A-Za-z0-9]{22}$/,
				);
				expect(getAppleMusicTrackUrl(card), card.id).toMatch(
					/^https:\/\/music\.apple\.com\/nl\/song\/\d+$/,
				);
			}
			for (const key of [
				"isrc",
				"spotifyTrackId",
				"appleMusicTrackId",
			] as const) {
				const ids = pack.cards.map((card) => card[key]);
				expect(new Set(ids).size, `${pack.id} ${key}`).toBe(ids.length);
			}
			const songs = pack.cards.map((card) =>
				normalizeHitsterAnswer(`${card.title} ${card.artistNames.join(" ")}`),
			);
			expect(new Set(songs).size, `${pack.id} songs`).toBe(songs.length);
		}
	});

	it("accepts any credited performer of a duet or feature", () => {
		const cards = listHitsterPacks().flatMap((pack) => pack.cards);
		const find = (title: string) => {
			const card = cards.find((entry) => entry.title === title);
			expect(card, title).toBeDefined();
			return card?.artistNames ?? [];
		};
		expect(find("Shallow")).toEqual(["Lady Gaga", "Bradley Cooper"]);
		expect(matchesHitsterArtist("bradley cooper", find("Shallow"))).toBe(true);
		expect(matchesHitsterArtist("Lady Gaga", find("Shallow"))).toBe(true);
		expect(matchesHitsterArtist("Dua Lipa", find("One Kiss"))).toBe(true);
		expect(matchesHitsterArtist("Calvin Harris", find("One Kiss"))).toBe(true);
		expect(
			matchesHitsterArtist("Brandy & Monica", find("The Boy Is Mine")),
		).toBe(true);
		expect(
			matchesHitsterArtist("brandy and monica", find("The Boy Is Mine")),
		).toBe(true);
		expect(matchesHitsterArtist("Brandy Monica", find("The Boy Is Mine"))).toBe(
			true,
		);
		expect(matchesHitsterArtist("and", find("The Boy Is Mine"))).toBe(false);
		const jaiHo = find("Jai Ho! (You Are My Destiny)");
		expect(
			matchesHitsterArtist("A.R. Rahman & The Pussycat Dolls", jaiHo),
		).toBe(true);
		expect(
			matchesHitsterArtist("The Pussycat Dolls and Nicole Scherzinger", jaiHo),
		).toBe(true);
		expect(matchesHitsterArtist("A.R. Rahman & Madonna", jaiHo)).toBe(false);
		expect(
			matchesHitsterArtist("Brandy & Brandy", find("The Boy Is Mine")),
		).toBe(false);
	});

	it("lists each artist once and credits a recording alike in every pack", () => {
		const artistsByIsrc = new Map<string, string[]>();
		for (const pack of listHitsterPacks()) {
			for (const card of pack.cards) {
				expect(card.artistNames.length, card.id).toBeGreaterThan(0);
				for (const name of card.artistNames) {
					expect(name.trim(), card.id).toBe(name);
					expect(name, card.id).not.toBe("");
				}
				const normalized = card.artistNames.map(normalizeHitsterAnswer);
				expect(new Set(normalized).size, card.id).toBe(normalized.length);
				const seen = artistsByIsrc.get(card.isrc);
				if (seen) {
					expect(card.artistNames, card.id).toEqual(seen);
				} else {
					artistsByIsrc.set(card.isrc, card.artistNames);
				}
			}
		}
	});

	it("spans at least 40 years in every pack but the nineties", () => {
		for (const pack of listHitsterPacks()) {
			if (pack.id === "nineties") continue;
			const years = pack.cards.map((card) => card.releaseYear);
			expect(
				Math.max(...years) - Math.min(...years),
				pack.id,
			).toBeGreaterThanOrEqual(40);
		}
	});

	it("limits nineties pack to 1990-1999", () => {
		const pack = listHitsterPacks().find((entry) => entry.id === "nineties");
		expect(pack).toBeDefined();
		for (const card of pack?.cards ?? []) {
			expect(card.releaseYear).toBeGreaterThanOrEqual(1990);
			expect(card.releaseYear).toBeLessThanOrEqual(1999);
		}
	});

	it("excludes tracks without preview audio in preview mode", () => {
		expect(getPlayableHitsterCards("normal", "preview")).toEqual([]);
	});

	it("looks up cards by id", () => {
		const card = getHitsterCard("rock", "rock-1");
		expect(card?.title).toBe("Smells Like Teen Spirit");
	});
});

describe("deck shuffle", () => {
	it("keeps all items and honours the injected rng", () => {
		const deck = shuffle([1, 2, 3, 4], () => 0);
		expect([...deck].sort()).toEqual([1, 2, 3, 4]);
		expect(HITSTER_MODES).toContain("coop");
	});
});

describe("hitsterWatchedGap", () => {
	const turn = {
		phase: "nowPlaying" as const,
		roundStartedAt: 300,
		turnOrder: ["a", "b"],
		activeIndex: 1,
	};
	const preview = { participantId: "b", turnStartedAt: 300, dropIndex: 2 };

	it("shows the live preview as tentative", () => {
		expect(hitsterWatchedGap({ ...turn, previewGap: preview })).toEqual({
			dropIndex: 2,
			locked: false,
		});
	});

	it("puts the lock-in over the preview", () => {
		expect(
			hitsterWatchedGap({
				...turn,
				previewGap: preview,
				pendingGuess: { dropIndex: 0 },
			}),
		).toEqual({ dropIndex: 0, locked: true });
	});

	it("shows nothing for another seat, another turn or outside the turn", () => {
		for (const state of [
			{ ...turn, previewGap: { ...preview, participantId: "a" } },
			{ ...turn, previewGap: { ...preview, turnStartedAt: 200 } },
			{ ...turn, phase: "reveal" as const, previewGap: preview },
			turn,
		]) {
			expect(hitsterWatchedGap(state)).toBeUndefined();
		}
	});
});
