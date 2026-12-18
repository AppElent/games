---
name: generate-game-content
description: Use when drafting puzzle/prompt/word-pack content for Arcade Club games (Word Links puzzles, Signal Words word packs, quiz sets, prompts) — enforces the validation-before-publication workflow and content quality rules.
---

# Generate Game Content

Content is data, not code. Generation and publication are separate steps: drafted content must pass the game's validator before it reaches players, and nothing is generated at runtime without validation. Content reaches players by one of two paths: a seed file shipped with the code, or a Workbench draft (below).

## Rules for all generated content

- Family-friendly, international English. Avoid politics, explicit content, slurs, medical/legal claims, current tragedies, and copyrighted fictional universes or branded game content (no NYT Connections puzzles, no Codenames word lists — write original items).
- No duplicate visible terms within one puzzle/board.
- Avoid ambiguity where a term could plausibly belong to two groups — unless it is a deliberate "tricky" decoy, in which case the intended group must be clearly more specific.
- Every item carries `difficulty` and, where the schema has it, an `explanation`.
- Match the game's TypeScript type exactly; run the game's validator over the finished file.

## Where content lives

| Game | Seed file | Validator |
| --- | --- | --- |
| Word Links | `packages/core/src/word-links-puzzles.ts` | `validateWordLinkPuzzle` in `packages/core/src/word-links.ts` |
| Signal Words | `packages/core/src/signal-words-packs.ts` | "word pack" tests in `packages/core/src/__tests__/signal-words.test.ts` |
| Music Timeline | `packages/core/src/hitster-packs.ts` | "packs" tests in `packages/core/src/__tests__/hitster.test.ts` |
| Beat the Clock | `packages/core/src/beat-the-clock-packs.ts` | "word packs" tests in `packages/core/src/__tests__/beat-the-clock.test.ts` |
| Quiz samples | `SAMPLE_QUESTIONS` in `convex/quiz.ts` | `quizQuestionValidator` |

## Workflow

1. Draft items as TypeScript data in the seed file.
2. Add/extend a test in `packages/core/src/__tests__/` that runs the validator over **every** seed item, so bad content fails CI.
3. `pnpm exec vitest run packages/core/src/__tests__/<game>.test.ts`.
4. Self-review for the quality rules above before committing.

## Workbench drafts

A signed-in user can draft content at `/workbench` without a code change. The draft is stored in the `contentDrafts` table as a JSON payload of one kind from `CONTENT_DRAFT_KINDS` (`word-links-puzzle`, `signal-words-pack`, `quiz-set`).

- `validateContentDraft(kind, payload)` in `packages/core/src/content-drafts.ts` checks every draft. `createDraft` and `updateDraft` in `convex/workbench.ts` store the field errors with the draft.
- `approveDraft` validates again and refuses with `draftInvalid` while any error remains. An approved `quiz-set` draft is inserted into `quizSets` and is playable at once. Approved word-links and signal-words drafts are only marked approved: to reach players they still go into the seed file through the workflow above.
- A new draft kind needs an entry in `CONTENT_DRAFT_KINDS`, `getDraftGameType` and `validateContentDraft`, with tests in `packages/core/src/__tests__/`.

## Word Links specifics

- 16 unique terms, exactly 4 groups of 4, difficulties easy/medium/hard/tricky (one each).
- The tricky group should contain terms that superficially fit other groups.
- Group labels must not appear verbatim among the terms.

## Signal Words specifics

- Packs of ≥ 100 single words, common nouns preferred, no proper nouns of living people, 3–12 characters, no duplicates case-insensitively.

## Music Timeline specifics

- At least 150 songs per pack. Add songs at the end: a card's id is its position, and running rooms store it.
- Every song has an ISRC, a Spotify track id and an Apple Music id of the same recording. Compare the artists and the length on both services, so a remix, live version or re-recording does not slip in.
- Check the Apple Music artist name, not only the length: sound-alike and tribute bands ("Real Abba Gold", "Abba Revival Band") match a hit's length within seconds.
- Look the Apple Music id up in the Dutch store (the links open `/nl/`) and check that it can be streamed there. Ids differ per store.
- The year is the first release of that recording, not of a compilation, remaster or re-release.
- A themed pack spans at least 40 years, so placing cards stays a real puzzle. Only a decade pack is narrower.
- Keep songs family-safe: skip songs marked explicit on either service (Apple's "cleaned" versions too) and songs whose title or best-known lyric is sexual.
- A new pack is safe to add, but an app or web tab on an older version cannot show its cards. Say so on the merge card.

## Beat the Clock specifics

- At least 400 words per pack in English and in Dutch, without case-insensitive duplicates. Add words at the end: running rooms store a word's position.
- Common nouns and well-known places and things, at most 24 characters. No brands and no titles of films or shows.
