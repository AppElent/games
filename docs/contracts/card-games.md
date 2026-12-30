---
type: contract
description: Read when changing card games (Pesten, Mau-Mau, Jokeren, Eenentwintigen, Hartenjagen, Klaverjassen, Gin Rummy, Boerenbridge, Toepen), the card engine, its stored state, seat claims or card art.
version: 1.13.0
status: current
---

# Card games

Card games add new games as rule configuration, with no backend or UI code, and look
and behave the same on web and mobile. Before changing the engine, its stored state or
seat claims, read [the decision](../adr/0001-card-games-use-rule-families-and-config.md).

## Behavior

- One catalog entry (`card-games`) leads to a hub at `/cards` listing every game in
  `CARD_GAMES` (Pesten, Mau-Mau, Jokeren, Eenentwintigen, Hartenjagen, Klaverjassen,
  Gin Rummy, Boerenbridge, Toepen).
- A game is a config file in `packages/core/src/cards/games/` for a rule family
  (`shedding`, `rummy`, `bank`, `tricks`, `gin`), so adding one to a family needs no
  backend or UI code.
- A view never holds another seat's hand. In gin the opponent's cards stay hidden until
  a knock lays the knocker's melds and deadwood face up, and the hand result shows both
  hands once it is scored.
- House rules are options over a game's `rules`, off by default unless marked `on`.
  An option with `withoutPowers` turns those special cards into plain cards, so a
  shedding game offers one such option per special card; one with `withPowers` gives a
  plain card a power (Mau-Mau's nine). The setup screens list both under "Special
  cards" (`specialCards` and `specialCardSwitch` in `table-view.ts`) and the rest under
  "House rules" (`houseRuleSwitches`).
- An option with `minPlayers` counts only at a table of at least that many players
  (`houseRuleApplies`). The engine reads the table size from the state (one hand per
  seat), so Convex, web and mobile enforce it alike: below the count a chosen rule is
  kept on the table but ignored, and `resolvedRules`, `familyRules` and the rules sheet
  take the seat count (null while friends are joining). Against the computer the setup
  screen knows the count and disables the switch below it; in a room it stays open
  with "Counts from N players", and the lobby names the count it waits for
  (`houseRuleLabel`). With `on`, such a rule is on by default from that many players. An option with `append` adds items to a
  list field instead of replacing it, so two such options combine (Toepen's
  `vuileWas`, shown as "Witte was ruilen", and armoede each add a kind of hand that may be swapped). Options that share a
  `group` exclude each other, such as match lengths or Boerenbridge's only up and
  only down;
  `toggleHouseRule` keeps the setup screens to one, and the server refuses two.
- Jokeren (`rummy`) has two house rules with engine support. `outInOne`
  (`outInOneMultiplier`) multiplies the others' penalty points when the winner
  opened and went out on the same turn (`openedThisTurn`); the round summary and the
  `roundEnd` caption (`inOne`) say so. `discardMustBeUsed` lets a seat take the top
  discard only when `discardPlan` finds a way to lay it this turn: a new meld with it
  (with the opening points if the seat has not opened), or, once open, a place on the
  table, if need be after swapping other held cards for jokers there first,
  refused with `cardsDiscardMustBeUsed`. Openings are searched over every legal
  meld in the hand, either copy of a card alike, with up to two spare jokers
  standing in for real cards of a run, and an opening may be followed by such
  swaps. Other lay-downs may come first, but
  none may leave the card without such a way (`cardsKeepDiscardUsable`), and the turn
  cannot end on a discard until it is laid (`cardsUseDiscardFirst`, `discardUsed`;
  the view's `discardToUse`). It shares the `discard` group with `stockOnly`. Bots
  follow the same plan. With `outInOne` on, with or without the discard rule, a
  bot that has not opened goes out in one go whenever one lay-down can leave it
  a single card (`goOutPlan`), taking the discard for it when that helps. The new state
  fields are optional.
- Gin Rummy (`gin`) has four house rules with engine support (Oklahoma and big
  gin are under [Gin](#gin-gin)) and one choice every knock offers. `upcardPass` deals into an `upcard` phase: the non-dealer
  takes the upcard (`takeDiscard`) or passes (`passUpcard`, a public `pass`
  event), then the dealer; the stock stays closed until someone took it or both
  passed (`cardsUpcardFirst`). After two passes the non-dealer must draw from the
  stock (`cardsUpcardPassed`); `upcardPassed` lists who passed and clears on
  that draw. `matchBonuses` adds, at match end, `gameBonus` (100) for the winner,
  `boxBonus` (25) per hand each seat won, and with `shutout` doubles the
  winner's total when the other seat won no hand. The state and view keep them
  apart in `bonuses` (`ginBonusRows` lists them); `totals` stay the hand points,
  so placement and the winner don't move. A knock may carry `melds`: the server
  checks they are valid, disjoint and in the hand (`cardsKnockMeldsInvalid`) and
  within the hand's knock limit; without them it lays the least deadwood. The tables
  knock with the best arrangement and offer "Choose melds" when
  `knockArrangements` finds more than one real choice (none for gin). The new
  state fields are optional.
- A table's bot strength is stored among its options as `strength:<level>`; see
  [Dice games](dice-games.md), which owns the table machinery both share.
- In the `bank` family every seat plays its own hand against a computer bank that is
  part of the game state, not a seat. Players pick a stake from a fixed set of points
  each round, and the bank's face-down card stays hidden until the bank plays. Text
  speaks of points only, never money or betting.
  Everyone's cards are face up, so opponents' seats list theirs as marks (`faceUpCards`).
  A settled round stays on show for `ROUND_PAUSE_MS` before stakes are offered again;
  that pause is the client's (`useRoundPause`), the state moves straight to `stake`.
- A seat on autopilot offers no moves of its own: the tables hide their buttons and
  hand taps while `onAutopilot(table)` holds, leaving only "take my seat back".
- A table is created in one step by `cardGames.createTable`, and joiners claim a seat
  through `ON_JOIN` (`convex/lib/tableSeats.ts`). A seat is proven by a secret the
  device keeps, since participant ids are public. Clients make it with
  `createSeatSecret` (two UUIDs), and the server takes only that shape
  (`isSeatSecret`). A signed-in player whose browser or device holds no secret
  for their seat, or holds one the table turns away, gets it back once auth
  settles: `reclaimSeat` hands their account the seat's existing secret, so their
  other devices stay seated. Guests, other accounts and removed players get
  nothing and watch. A guest sees the table at once; only a settled sign-in
  holds the loading state, and a turned-away seat shows its error only if the
  reclaim then finds no seat either. Signing out or into another account drops
  the seat the last account held, and the next sign-in asks for its own.
- Web (`src/components/cards`) and mobile (`apps/mobile/src/features/cards`) draw the
  same card art from `packages/core/src/cards/art.ts` and derive the same table logic
  (names, hints, fresh cards, flights) from `packages/core/src/cards/table-view.ts`.

## Gin (`gin`)

- `knockLimit` is the most deadwood a knock may leave; `straightGin` sets it to 0, so
  only gin goes out (refused with `cardsGinOnly`).
- `oklahoma` (shares group `knockLimit` with `straightGin`): each deal stores its own
  limit in the optional state field `knockLimit`, from the first upcard's points; an
  ace stores 0. The view carries it (null without Oklahoma) and the tables show it
  until someone knocks (`ginKnockLimitNote`). The bot reads the same limit.
- `bigGinBonus` (house rule `bigGin`): with all eleven cards in melds after drawing, the
  `bigGin` action goes out without a discard and scores the defender's deadwood plus
  this bonus. The result and its `handEnd` event keep `kind: "gin"` with `big: true`
  (and `knock.big`), so builds that predate big gin read it as a gin. Refusals:
  `cardsNoBigGin`, `cardsNotBigGin`. The bot always takes it, and takes the discard
  that completes it.
- A build that predates Oklahoma offers a knock by the rules' limit; the server
  refuses one over the hand's limit. That build shows `cardsKnockTooHigh` as is and
  `cardsGinOnly` (ace up) as its generic error; the hand stays as it was.

## Trick-taking (`tricks`)

`packages/core/src/cards/tricks.ts` deals the hands, optionally has a seat call trump,
passes cards or takes bids, then plays tricks: the first card sets the suit, others
must follow it if they can, and the highest card of that suit (or the highest trump)
takes the trick and leads the next. When the hands are empty the deal is scored; the
match ends after the deal in which someone reaches `target`, after `deals` deals, or
after the schedule's last deal, or, with `matchEnd: "lastStanding"`, seats drop out at
`target` and the last one in wins.

A game sets these `TricksRules` fields:

| Field | What it decides | Hartenjagen | Toepen | Boerenbridge |
| --- | --- | --- | --- | --- |
| `ranks` | Rank order, low to high, and which ranks are dealt | 2 to A, full deck | J Q K A 7 8 9 10 (32 cards) | 2 to A, full deck |
| `stripped` | Faces removed per seat count, so the deck divides evenly | 3: D2; 5: D2 C3; 6: D2 C3 D3 C4 | none | none |
| `passing` | Cards passed before a deal and the direction cycle; null for none | 3, left/right/across/keep | null | null |
| `firstLead` | The face that opens each deal; null means left of the dealer leads | C2 | null | null |
| `breaking` | A suit nobody leads until it has been played, and faces that also break it | hearts | null | null |
| `cleanFirstTrick` | Optional. On a deal's first trick a seat that can't follow may not play a penalty card (one worth more than 0 points), unless its hand holds nothing else (refused with `cardsNoPointsFirstTrick`) | absent (on with house rule `cleanFirstTrick`) | absent | absent |
| `schedule` | Which function in `SCHEDULES` sets each seat's hand size per deal; cards left over stay undealt, and a schedule with no next deal ends the match | `fullDeck` | `fourEach` | `upDown` (`up`, `down`) |
| `maxHand` | Optional. No hand bigger than this for `up`, `down` and `upDown` (house rule `shortHands`: 7); nothing changes where the deck already deals fewer | absent | absent | absent (7 with `shortHands`) |
| `trumpChoice` | Which function in `TRUMPS` picks a deal's trump suit from the undealt cards | `none` | `none` | `turnUp` |
| `seating` | Which function in `SEATINGS` puts seats into teams; partners share a total | `alone` | `alone` | `alone` |
| `scoring` | Which function in `SCORERS` turns tricks taken into points | `penaltyCards` | `lastTrick` | `bids` |
| `suitPoints`, `cardPoints` | Points per card; a face overrides its suit | hearts 1, SQ 13 | none | none |
| `shootTheMoon` | Taking every positive card gives their total to everyone else | on | off | off |
| `target` | The total that ends the match, or puts a seat out; null: the match ends after the schedule's last deal | 100 | 10 | null |
| `matchEnd` | Optional. `lowestAtTarget`: the match ends once someone reaches `target`; `lastStanding`: seats drop out at `target`, are dealt nothing, and the last one in wins | default | `lastStanding` | default |
| `knocking` | Optional. Stakes: each deal starts at 1 and any seat may knock to raise it (below); `lastLife` starts a deal at 2 while someone is one point from out | absent | `{ lastLife: false }` | absent |
| `swapHands` | Optional. Rank sets: a hand made only of one set's ranks may be swapped for undealt cards before the deal's first card | absent | empty; house rules append to it | absent |
| `fourOfAKind` | Optional. A seat dealt four of one rank may show them before the first card and win the deal | absent | house rule `fourOfAKind` | absent |
| `blindKnock` | Optional. Hands are dealt face down; a seat may knock before it looks and must look before it plays | absent | house rule `blindKnock` | absent |
| `witteWas` | Optional. Ranks: a hand of only these may be shown before any knock or card for a new deal; a false claim costs 1 point | absent | house rule `witteWas`: J Q K A | absent |
| `bidding` | Optional. A bidding phase before play, the dealer rule and the bid scores | absent | absent | dealer may not match; 10 + 2 a trick met, −2 a trick off |
| `highWins` | Optional. The highest total wins instead of the lowest | absent | absent | on |

Klaverjassen adds these optional fields; leaving one out keeps Hartenjagen's behaviour:

| Field | What it decides | Klaverjassen |
| --- | --- | --- |
| `trumpRanks` | Rank order inside the trump suit, low to high | J 9 A 10 K Q 8 7 (high to low) |
| `callTrump` | Seats call trump in a `trump` phase before passing, bidding and play; `trumpChoice` picks the suit put to them (`random`), or `none` has the first seat name it | on, `random` |
| `mustTrump` | A void seat must trump and overtrump (`always`, Rotterdams), or, when void, not while its partner holds the trick (`unlessPartnerWins`, Amsterdams). Going higher when trumps are led holds under both, and undertrumping is refused while another card can be played | `always` |
| `rankPoints`, `trumpPoints` | Points per rank outside and inside trump, for the `pointsAndRoem` scorer | A 11, 10 10, K 4, Q 3, J 2; trump J 20, 9 14 |
| `lastTrickBonus` | Points for taking the last trick | 10 |
| `roem` | Each trick's roem (`roem.ts`) goes to its taker | on |
| `pitBonus` | Roem for a team taking every trick | 100 |
| `deals` | The match ends after this many deals, for a schedule that never runs out | 16 (with `target` null and `highWins` on) |

The `pointsAndRoem` scorer counts per team: the team that called trump (`maker`) must
score more than half of all points and roem, or it goes nat and the other team scores
everything. With `seating: "opposite"` every seat carries its team's score, so team
totals are any member's total. The view adds `teams`, `offered`, `trumpPassed`,
`maker`, `roem` and `lastDeal` (the last deal per team) for the team strip, trump call
and deal summary.

House rules are shallow patches on these fields, as in the other families.

- Privacy: `viewTricks` shows a seat only its own hand, the cards it set aside to pass
  and the cards it was passed. Trick cards, cards taken, bids and the card turned up
  for trump are public.
- Bidding goes round from left of the dealer, who bids last. Unless
  `dealerMayMatch`, the dealer may not bid the number that makes the bids add up to
  the tricks in the deal (`blockedBid`; refused with `cardsDealerBid`). Play starts
  left of the dealer once the dealer has bid.
- `upDown` deals 1 card, one more each deal up to `floor(deck / seats)`, then back
  down to 1: 3 seats play 33 deals, 7 seats 13. When the deck deals out exactly
  (4 seats at 13 cards), `turnUp` finds no card and the deal has no trump.
- New state fields (`bids`, `turnedUp`) are optional, so Hartenjagen tables dealt
  before them still read.
- Passing is simultaneous: each seat chooses, and the exchange happens once every seat
  has. "Across" is skipped for an odd number of seats.
- The bot picks its card through `CARD_CHOOSERS`, keyed by `scoring`. For penalty cards
  it ducks under the winning card, dumps its most dangerous card when it cannot follow,
  and passes its most dangerous cards. Above Easy, where `shootTheMoon` is on, it also
  shoots the moon: with a hand that should take every trick that matters, judged
  against the cards still out, it passes its lowest cards, leads cards nobody can
  beat and wins every trick it can, and drops back to ducking once anyone else takes
  a penalty card. Once half the deal is played and one other seat holds every
  penalty card taken, it takes a trick with a point in it to stop that seat, and
  never feeds it one when void. Easy plays as before (`botTricksMove`'s `strength`). Under `lastTrick` it spends its weakest legal
  card and keeps the best for the last trick. For points and roem it calls trump on a
  strong hand, draws trumps with the top trump, feeds points to a partner holding the
  trick and wins cheaply. A top side card counts as a sure winner only while no
  opponent known to be out of its suit (`voids`, filled from cards played face up) can
  still trump it. It never plays an illegal card.
- In a bidding game the bot bids the nearest allowed number to its estimate: each
  trump by rank, side ace, king and queen (guarded or not), long and short side suit
  adds the tricks it took in bot-against-bot play at that player count
  (`BID_WEIGHTS`, rounded a little low because that meets more bids). Without trump
  it counts aces, guarded kings and queens with two more of their suit, worth less
  at a fuller table. It then wins as cheaply as it can while short of
  its bid and loses with its highest losing card once it has it. Refitting the
  weights: play whole bot matches per player count, regress tricks taken on those
  counts, and check `bidsMet` in `boerenbridge.test.ts` does not drop.
- Setup shows how long a growing-and-shrinking schedule runs at the chosen table
  size (`matchLength`: rounds and the biggest hand), or the range over every table
  size while friends are still joining.
- The seat note "Passed" (`trumpPassed`) marks the seats that passed on the suit on offer;
  once everyone has and the first seat must name a suit, no seat is marked.
- A trump call is two actions, `passTrump` and `chooseTrump`; refusals are
  `cardsNotCallingTrump`, `cardsCallTrumpFirst`, `cardsMustChooseTrump` and
  `cardsTrumpNotOffered`. Follow refusals add `cardsMustTrump`, `cardsMustOvertrump` and
  `cardsNoUndertrump`.

### Stakes (`knocking`)

- Any seat still in the deal may knock at any time while cards are being played, not
  only on its turn. The stake rises by 1 and the deal moves to the `knocking` phase:
  every other seat still in answers `stay` or `fold`, asked from the knocker's left.
  Nobody plays until all have answered; answers are public as they come.
- A seat may not knock twice in a row (`cardsKnockedLast`), nor once its total plus
  the stake reaches `target` under `lastStanding` (`cardsKnockAtLimit`).
- Folding costs the stake from before the raise, at once (`paid`), and the seat's
  hand goes face down (`mucked`). A card it already played stays in the open trick:
  if it led, it still sets the suit to follow, but it cannot win. If only one seat is
  left, it wins the deal on the spot. Otherwise play resumes; if the seat to play
  folded, the next seat still in plays, and a trick everyone left has played to is
  taken.
- Swapping (`swapHands`): before the deal's first card, a seat whose hand is made only
  of one set's ranks may swap it for undealt cards, face down. A new hand that
  qualifies again may be swapped again while undealt cards last.
- Four of a kind (`fourOfAKind`, action `showFour`): before the deal's first card, a
  seat holding four of one rank shows them (`shown`, public) and wins the deal at the
  current stake, during a pending knock too. Any other hand is refused
  (`cardsNotFourOfAKind`).
- Blind knock (`blindKnock`): hands are dealt face down (`looked`, per seat). The view
  holds a seat's hand back until it `look`s, and offers no swap or claim before then,
  so nothing leaks. A knock before looking is a normal knock, marked `blind` on its
  `raise` event. Playing, swapping and claiming need a look first (`cardsLookFirst`).
- Witte was (`witteWas`, action `showWitteWas { hand }`): before any knock, fold or
  card, while the stake is still 1, any seat may claim; the hand goes face up. A true
  claim deals every seat again at the same round and dealer. A false one stays shown
  (`shown`), adds `WITTE_WAS_PENALTY` (1) to the seat's `paid`, and the deal plays on;
  after it nobody may claim this deal (`cardsAlreadyShown`). After a knock or a
  last-life raise it is `cardsWitteWasTooLate`. `hand` is the hand the claimant saw:
  a claim that no longer matches it (someone else's redeal landed first) is refused
  (`cardsHandChanged`), unshown and free.
- When a false witte was's point takes the deal's winner over the limit along with
  everyone else, the deal's winner stays in and wins the match. Standings list the
  match's winners first, as a winner can end level with a seat that went out.
- `lastTrick` scoring: the winner of the last trick, the seat that showed four of a
  kind, or the last seat in, wins; every other seat still in loses the stake.
- The bot knocks with cards no unseen card of their suit can beat (now and then
  without, so a knock is not a tell), stays in with such a card or a strong rank,
  stays when folding would put it out anyway, and swaps a hand of only weak cards.
  It looks at a face-down hand at once, now and then knocking blind first on its own
  turn, always shows four of a kind (before answering a knock too), and claims witte
  was only when it is true.
- Privacy: `stock` and `mucked` never reach a view, nor a hand not looked at yet.
- Older tables: the new state fields are optional, so Hartenjagen tables dealt before
  them still read.

### Extension points for later games

Toepen used the rank order, schedule, stakes, scoring and match-end points;
Boerenbridge used the schedule, trump, bidding, scoring and match-end points, and
Klaverjassen added rank order in trump, the trump call, must-trump, team seating, roem,
its scorer and the deal-count match end. The strategy maps (`SCHEDULES`, `TRUMPS`,
`SEATINGS`, `SCORERS`, `CARD_CHOOSERS`) hold only what the current games use; a later
game adds an entry and names it in its rules. The rest are new fields with a default
that keeps the existing games unchanged, not a new family.

- **Rank order**: `ranks` already decides strength and the deck. Toepen sets
  `["J","Q","K","A","7","8","9","10"]` and gets its 32-card deck from that.
- **Trump**: `trickWinner` honours `TricksState.trump` and `trumpRanks`. `TRUMPS`
  entries take the undealt cards and the deal's random source and return the suit and
  any card turned up for it (Boerenbridge's `turnUp`, Klaverjassen's `random` offer).
- **Follow rules**: `legalTricksCards` is the single place that decides legal cards;
  `mustTrump` is read there.
- **Team seating**: `SEATINGS.opposite`; the tables show a team strip and team rows
  whenever `teams` has partners (`isTeamGame`).
- **Round schedule**: a `SCHEDULES` entry, from the deck, seat count and round; null
  ends the match. With cards left undealt the `firstLead` card may be in no hand, so
  such a game sets `firstLead` to null.
- **Bidding and stakes**: `bidding` adds a phase before `playing`, after any trump call
  and passing, with its own action and refusal codes. Toepen's `knocking` is a phase
  that interrupts play.
- **Scoring**: a new entry in `SCORERS`, plus its card chooser in `CARD_CHOOSERS`.
  Toepen's `lastTrick` also names the deal's winner.
- **Match end**: `scoreDeal` ends at `target`, after `deals`, or when the schedule has
  no next deal, with `highWins` picking the winner. `matchEnd: "lastStanding"`
  (Toepen) puts seats out at `target` instead.

## Acceptance

- `packages/core/src/__tests__/{cards,cards-bank,card-table-view,card-house-rules,tricks,toepen,boerenbridge,klaverjassen}.test.ts` and
  `convex/cardGames.test.ts` pass.
