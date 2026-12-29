import type { CardId } from "@arcadeclub/core/cards/deck";
import { type CardGame, familyRules } from "@arcadeclub/core/cards/engine";
import type { Meld } from "@arcadeclub/core/cards/melds";
import type { RummyView } from "@arcadeclub/core/cards/rummy";
import {
	meldCardNames,
	onAutopilot,
	rummyHint,
	rummyMeldAction,
	rummyTurn,
	seatName,
	sortCards,
} from "@arcadeclub/core/cards/table-view";
import { ArrowDownUp, ListOrdered } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActionButton } from "#/components/table/ActionButton";
import { fmt, plural, useI18n, useMessages } from "#/lib/i18n";
import { Sheet } from "./Chrome";
import { EndOverlay } from "./EndOverlay";
import { PlayingCard, useCardName } from "./PlayingCard";
import { ScoreBoard } from "./ScoreBoard";
import {
	Hand,
	Piles,
	SeatRow,
	TableFrame,
	TurnStatus,
	useFreshCards,
} from "./Table";
import type { CardTableBundle, CardTableControls } from "./useCardTable";
import { useCardWords } from "./useCardWords";
import { useFlights } from "./useFlights";
import {
	cardAttr,
	findCard,
	findMeldTarget,
	meldTargetAttr,
	meldZone,
	zoneAttr,
} from "./zones";

export function RummyTable({
	game,
	table,
	view,
	controls,
}: {
	game: CardGame;
	table: CardTableBundle;
	view: RummyView;
	controls: CardTableControls;
}) {
	const { locale } = useI18n();
	const { games, serverErrors } = useMessages();
	const cards = games.cards;
	const words = useCardWords();
	const cardName = useCardName();
	const rootRef = useRef<HTMLDivElement>(null);
	const [selected, setSelected] = useState<CardId[]>([]);
	const [staged, setStaged] = useState<CardId[][]>([]);
	const [sortBy, setSortBy] = useState<"suit" | "rank">("suit");
	const [scoresOpen, setScoresOpen] = useState(false);
	const [resultShown, setResultShown] = useState(false);
	const melds = view.melds;
	const meldCard = useMemo(
		() => (id: number) => melds.find((m) => m.id === id)?.cards[0] ?? null,
		[melds],
	);
	const flights = useFlights(
		rootRef,
		view.events,
		table.you,
		table.seats.length,
		meldCard,
	);

	const rummyRules = familyRules(
		game,
		table.options,
		table.seats.length,
		"rummy",
	);
	if (!rummyRules) {
		throw new Error("RummyTable needs a rummy game");
	}
	const rules = rummyRules;
	const name = cards.games[game.id].name;
	const you = table.you;
	const turn = rummyTurn({
		view,
		rules,
		you,
		selected,
		staged,
		autopilot: onAutopilot(table),
	});
	const {
		live,
		mine,
		drawing,
		playing,
		opened,
		inHand,
		selection: liveSelection,
		shape,
		shapePoints,
		stagedPoints,
		keepsOne,
		canOpen,
		openingWithShape,
		canOpenNow,
		singleCard,
		canDiscard,
		canTakeDiscard,
	} = turn;

	// A rematch shows its own last round again when that game ends.
	useEffect(() => {
		if (view.phase !== "finished") {
			setResultShown(false);
		}
	}, [view.phase]);

	// Anything selected or set aside belongs to this turn only.
	useEffect(() => {
		if (!playing) {
			setSelected([]);
			setStaged([]);
		}
	}, [playing]);

	const fresh = useFreshCards(view.hand, mine, view.events);
	const handShown = sortCards(inHand, sortBy);

	// A target can sit below the fold when the table is full of melds.
	const selectionKey = liveSelection.join();
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the selection changes.
	useEffect(() => {
		const root = rootRef.current;
		if (root) {
			findMeldTarget(root)?.scrollIntoView({ block: "nearest" });
		}
	}, [selectionKey]);

	function toggle(card: CardId) {
		setSelected((current) =>
			current.includes(card)
				? current.filter((item) => item !== card)
				: [...current, card],
		);
	}

	function runMeldAction(
		meld: Meld,
		action: NonNullable<ReturnType<typeof rummyMeldAction>>,
	) {
		const card = liveSelection[0];
		flights.playFrom(card, findCard(document, card), () =>
			controls.act(
				action.type === "add"
					? {
							type: "layDown",
							additions: [{ meldId: meld.id, cards: action.order }],
						}
					: {
							type: "layDown",
							swaps: [{ meldId: meld.id, card }],
						},
			),
		);
		setSelected([]);
	}

	function layNow() {
		controls.act({ type: "layDown", melds: [liveSelection] });
		setSelected([]);
	}

	function stage() {
		setStaged((current) => [...current, liveSelection]);
		setSelected([]);
	}

	function openWithSelection() {
		controls.act({ type: "layDown", melds: [...staged, liveSelection] });
		setStaged([]);
		setSelected([]);
	}

	function openWithStaged() {
		controls.act({ type: "layDown", melds: staged });
		setStaged([]);
		setSelected([]);
	}

	function discard() {
		if (!singleCard) {
			return;
		}
		flights.playFrom(singleCard, findCard(document, singleCard), () =>
			controls.act({ type: "discard", card: singleCard }),
		);
		setSelected([]);
	}

	const hint = rummyHint(turn, view, rules, staged, { serverErrors, words });

	const meldKind = (meld: Meld) =>
		meld.kind === "set" ? cards.rummy.meldSet : cards.rummy.meldRun;

	const finished = view.phase === "finished";
	const best = Math.min(...view.totals);
	const standings = view.totals
		.map((total, seat) => ({ total, seat }))
		.sort((a, b) => a.total - b.total);

	return (
		<TableFrame
			game={game}
			rootRef={rootRef}
			table={table}
			name={name}
			error={controls.error}
			flightLayer={flights.layer}
			topExtra={
				<>
					<span className="seat-note hidden px-2 sm:block">
						{fmt(cards.rummy.roundLabel, {
							round: view.round,
							total: view.totalRounds,
						})}
					</span>
					<button
						type="button"
						className="icon-chip"
						aria-label={cards.rummy.scoresButton}
						onClick={() => setScoresOpen(true)}
					>
						<ListOrdered className="h-4 w-4" aria-hidden="true" />
						<span>{cards.rummy.scoresButton}</span>
					</button>
					{you !== null ? (
						<button
							type="button"
							className="icon-chip"
							aria-label={
								sortBy === "suit"
									? cards.table.sortByRank
									: cards.table.sortBySuit
							}
							onClick={() =>
								setSortBy((current) => (current === "suit" ? "rank" : "suit"))
							}
						>
							<ArrowDownUp className="h-4 w-4" aria-hidden="true" />
							<span>
								{sortBy === "suit"
									? cards.table.sortByRank
									: cards.table.sortBySuit}
							</span>
						</button>
					) : null}
				</>
			}
			seats={
				<SeatRow
					table={table}
					handCounts={view.handCounts}
					turn={live ? view.turn : null}
					flash={flights.flash}
					controls={controls}
					note={(seat) => (
						<>
							{view.opened[seat] ? (
								<span role="img" aria-label={cards.rummy.opened}>
									{"✓ "}
								</span>
							) : null}
							{view.scores.length > 0
								? plural(locale, view.totals[seat], cards.rummy.totalPoints)
								: "\u00a0"}
						</>
					)}
				/>
			}
			center={
				<div className="rummy-board">
					<Piles
						pending={controls.pending}
						stockCount={view.stockCount}
						top={view.top}
						underTop={view.underTop}
						landing={flights.landing}
						stockAction={
							drawing
								? {
										label: cards.rummy.drawStock,
										run: () => controls.act({ type: "drawStock" }),
										pulse: true,
									}
								: undefined
						}
						discardAction={
							canTakeDiscard && view.top
								? {
										label: fmt(cards.rummy.takeDiscard, {
											card: cardName(view.top),
										}),
										run: () => controls.act({ type: "takeDiscard" }),
										pulse: true,
									}
								: undefined
						}
					/>
					<div className="meld-area">
						{view.melds.length === 0 ? (
							<p className="meld-empty">{cards.rummy.tableEmpty}</p>
						) : null}
						{view.melds.map((meld) => {
							const action = rummyMeldAction(turn, meld);
							const kind = meldKind(meld).toLowerCase();
							const faces = meldCardNames(cards, meld);
							const content = meld.cards.map((card, index) => (
								<PlayingCard
									key={card}
									card={card}
									label={action ? undefined : faces[index]}
								/>
							));
							return action ? (
								<ActionButton
									key={meld.id}
									className="meld"
									{...meldTargetAttr}
									{...zoneAttr(meldZone(meld.id))}
									aria-label={`${fmt(
										action.type === "add"
											? cards.rummy.addToMeld
											: cards.rummy.swapOnMeld,
										{ kind },
									)}: ${faces.join(", ")}`}
									pending={controls.pending}
									onClick={() => runMeldAction(meld, action)}
								>
									{content}
								</ActionButton>
							) : (
								<section
									key={meld.id}
									className="meld"
									{...zoneAttr(meldZone(meld.id))}
									aria-label={meldKind(meld)}
								>
									{content}
								</section>
							);
						})}
					</div>
				</div>
			}
			status={
				<>
					{staged.length > 0 ? (
						<section className="staged" aria-label={cards.rummy.stagedLabel}>
							{staged.map((group) => (
								<div key={group.join()} className="meld">
									{group.map((card) => (
										<PlayingCard
											key={card}
											card={card}
											label={cardName(card)}
										/>
									))}
								</div>
							))}
						</section>
					) : null}
					{playing && !opened && staged.length > 0 ? (
						<>
							<p className="status-hint">
								{fmt(cards.rummy.openingProgress, {
									have: stagedPoints,
									needed: rules.openingPoints,
								})}
							</p>
							<div className="opening-meter" aria-hidden="true">
								<i
									style={{
										width: `${Math.min(100, (stagedPoints / rules.openingPoints) * 100)}%`,
									}}
								/>
							</div>
						</>
					) : null}
					<TurnStatus
						table={table}
						controls={controls}
						events={view.events}
						turn={view.turn}
						live={live}
						mine={mine}
						hint={hint}
					>
						{canOpenNow ? (
							<ActionButton
								className="btn-gold"
								pending={controls.pending}
								onClick={openWithSelection}
							>
								{fmt(cards.rummy.openingConfirm, {
									points: openingWithShape,
								})}
							</ActionButton>
						) : null}
						{playing && !opened && shape ? (
							<ActionButton
								className={canOpenNow ? "btn-ghost" : "btn-gold"}
								onClick={stage}
							>
								{fmt(cards.rummy.stageMeld, { points: shapePoints })}
							</ActionButton>
						) : null}
						{playing && opened && shape && keepsOne ? (
							<ActionButton
								className="btn-gold"
								pending={controls.pending}
								onClick={layNow}
							>
								{fmt(cards.rummy.layMeld, { points: shapePoints })}
							</ActionButton>
						) : null}
						{canOpen ? (
							<ActionButton
								className="btn-gold"
								pending={controls.pending}
								onClick={openWithStaged}
							>
								{fmt(cards.rummy.openingConfirm, { points: stagedPoints })}
							</ActionButton>
						) : null}
						{staged.length > 0 ? (
							<ActionButton className="btn-ghost" onClick={() => setStaged([])}>
								{cards.rummy.openingCancel}
							</ActionButton>
						) : null}
						{canDiscard ? (
							<ActionButton
								className="btn-gold"
								pending={controls.pending}
								onClick={discard}
							>
								{cards.rummy.discardCard}
							</ActionButton>
						) : null}
						{playing && liveSelection.length > 1 ? (
							<ActionButton
								className="btn-ghost"
								onClick={() => setSelected([])}
							>
								{cards.rummy.clearSelection}
							</ActionButton>
						) : null}
					</TurnStatus>
				</>
			}
			hand={
				<Hand
					cards={handShown}
					label={cards.table.handLabel}
					fresh={fresh}
					render={(card, style) => (
						<button
							type="button"
							className="hand-card"
							style={style}
							{...cardAttr(card)}
							aria-label={cardName(card)}
							aria-pressed={liveSelection.includes(card)}
							aria-disabled={!playing}
							data-selected={liveSelection.includes(card)}
							data-new={fresh.has(card)}
							onClick={() => {
								if (playing) {
									toggle(card);
								}
							}}
						>
							<PlayingCard card={card} />
						</button>
					)}
				/>
			}
			overlays={
				<>
					<Sheet
						open={scoresOpen}
						title={cards.rummy.scoresHeading}
						onClose={() => setScoresOpen(false)}
					>
						<p className="mb-3 text-sm font-semibold">
							{fmt(cards.rummy.roundLabel, {
								round: view.round,
								total: view.totalRounds,
							})}
						</p>
						<ScoreBoard
							table={table}
							scores={view.scores}
							totals={view.totals}
							empty={cards.rummy.noScores}
							totalLabel={cards.rummy.scoreTotal}
						/>
						<p className="mt-3 text-sm text-[var(--ivory-muted)]">
							{cards.rummy.lowestWins}
						</p>
					</Sheet>
					<Sheet
						open={view.phase === "roundOver" || (finished && !resultShown)}
						dismissable={finished}
						title={fmt(cards.rummy.roundOver, { round: view.round })}
						onClose={() => {
							if (finished) {
								setResultShown(true);
							}
						}}
					>
						<p className="mb-3 text-base font-bold">
							{view.roundWinner === null
								? cards.rummy.roundNoWinner
								: view.roundWinner === you
									? cards.rummy.roundYouOut
									: fmt(cards.rummy.roundWinner, {
											name: seatName(cards, table, view.roundWinner),
										})}
						</p>
						{view.roundMultiplier > 1 ? (
							<p className="mb-3 text-sm font-semibold">
								{cards.rummy.roundInOne}
							</p>
						) : null}
						<div className="mb-4">
							<ScoreBoard
								table={table}
								scores={view.scores}
								totals={view.totals}
								empty={cards.rummy.noScores}
								totalLabel={cards.rummy.scoreTotal}
							/>
						</div>
						<ul className="mb-4 flex flex-col gap-2">
							{view.revealed?.map((hand, seat) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: seats are fixed during a game.
								<li key={seat}>
									<p className="mb-1 text-xs font-semibold">
										{seatName(cards, table, seat)}
									</p>
									{hand.length === 0 ? (
										<p className="text-xs opacity-70">{cards.table.noCards}</p>
									) : (
										<div
											className="meld"
											style={{ "--card-w": "34px" } as React.CSSProperties}
										>
											{sortCards(hand, sortBy).map((card) => (
												<PlayingCard
													key={card}
													card={card}
													label={cardName(card)}
												/>
											))}
										</div>
									)}
								</li>
							))}
						</ul>
						{!finished && you === null ? (
							<p className="status-hint sheet-foot">
								{cards.rummy.waitingNextRound}
							</p>
						) : null}
						{finished || you !== null ? (
							<div className="sheet-foot">
								<ActionButton
									className="btn-gold w-full"
									pending={controls.pending}
									onClick={() =>
										finished
											? setResultShown(true)
											: controls.act({ type: "nextRound" })
									}
								>
									{finished
										? cards.rummy.seeResult
										: fmt(cards.rummy.nextRound, { round: view.round + 1 })}
								</ActionButton>
							</div>
						) : null}
					</Sheet>
					{finished && resultShown ? (
						<EndOverlay
							table={table}
							winners={view.winners}
							controls={controls}
							title={
								view.winners.length > 1
									? cards.rummy.matchTie
									: you !== null && view.winners.includes(you)
										? cards.rummy.matchYouWin
										: fmt(cards.rummy.matchWinner, {
												name: seatName(cards, table, view.winners[0]),
											})
							}
						>
							<ol className="mt-4 flex flex-col gap-1 text-left">
								{standings.map(({ total, seat }) => (
									<li
										key={seat}
										className="standing flex justify-between gap-3 rounded-md px-2 py-1.5"
										data-best={total === best}
									>
										<span className="truncate font-semibold">
											{seatName(cards, table, seat)}
										</span>
										<span>
											{plural(locale, total, cards.rummy.totalPoints)}
										</span>
									</li>
								))}
							</ol>
						</EndOverlay>
					) : null}
				</>
			}
		/>
	);
}
