import type { CardId } from "@arcadeclub/core/cards/deck";
import { type CardGame, familyRules } from "@arcadeclub/core/cards/engine";
import type {
	GinArrangement,
	GinBonuses,
	GinHandResult,
	GinView,
} from "@arcadeclub/core/cards/gin";
import type { Meld } from "@arcadeclub/core/cards/melds";
import {
	ginBonusRows,
	ginHint,
	ginKnockLimitNote,
	ginLayoffOrder,
	ginMeldMarks,
	ginResultText,
	ginScoreBreakdown,
	ginTurn,
	groupGinHand,
	meldCardNames,
	onAutopilot,
	seatName,
	sortCards,
} from "@arcadeclub/core/cards/table-view";
import { ArrowDownUp, ListOrdered } from "lucide-react";
import {
	type CSSProperties,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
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

type Sort = "melds" | "suit";

/** One seat's hand as it was scored: melds, then deadwood. */
function ShownHand({
	shown,
	deadwood,
	laidOff = [],
}: {
	shown: GinHandResult["shown"][number];
	deadwood: number;
	/** Cards in these melds that the defender laid off. */
	laidOff?: readonly CardId[];
}) {
	const { locale } = useI18n();
	const cards = useMessages().games.cards;
	const cardName = useCardName();
	const small = { "--card-w": "34px" } as CSSProperties;
	return (
		<div className="flex flex-wrap items-center gap-2">
			{shown.melds.map((meld) => (
				<div key={meld.join()} className="meld" style={small}>
					{meld.map((card) =>
						laidOff.includes(card) ? (
							<PlayingCard
								key={card}
								card={card}
								className="laid-off"
								label={`${cardName(card)}, ${cards.gin.laidOffCard}`}
							/>
						) : (
							<PlayingCard key={card} card={card} label={cardName(card)} />
						),
					)}
				</div>
			))}
			{shown.deadwood.length > 0 ? (
				<div className="meld" data-deadwood="true" style={small}>
					{sortCards(shown.deadwood, "suit").map((card) => (
						<PlayingCard key={card} card={card} label={cardName(card)} />
					))}
				</div>
			) : null}
			<p className="text-xs">
				{plural(locale, deadwood, cards.gin.deadwoodPoints)}
			</p>
		</div>
	);
}

/** Each seat's match bonuses at match end, one line per kind. */
function BonusBreakdown({
	bonuses,
	totals,
	table,
}: {
	bonuses: GinBonuses;
	totals: readonly number[];
	table: CardTableBundle;
}) {
	const words = useCardWords();
	const cards = words.cards;
	return (
		<section className="mt-4 text-left" aria-labelledby="gin-bonus-heading">
			<h3 id="gin-bonus-heading" className="mb-2 text-sm font-bold">
				{cards.gin.bonusHeading}
			</h3>
			<div className="flex flex-col gap-3">
				{totals.map((total, seat) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: seats are fixed during a game.
					<dl key={seat} className="text-sm">
						<dt className="font-semibold">{seatName(cards, table, seat)}</dt>
						{ginBonusRows(bonuses, total, seat, words).map((row) => (
							<dd
								key={row.label}
								className={`flex justify-between gap-3${row.final ? " font-bold" : ""}`}
							>
								<span>{row.label}</span>
								<span>{row.value}</span>
							</dd>
						))}
					</dl>
				))}
			</div>
		</section>
	);
}

export function GinTable({
	game,
	table,
	view,
	controls,
}: {
	game: CardGame;
	table: CardTableBundle;
	view: GinView;
	controls: CardTableControls;
}) {
	const { locale } = useI18n();
	const { games, serverErrors } = useMessages();
	const cards = games.cards;
	const words = useCardWords();
	const cardName = useCardName();
	const rootRef = useRef<HTMLDivElement>(null);
	const [selected, setSelected] = useState<CardId[]>([]);
	const [sortBy, setSortBy] = useState<Sort>("melds");
	const [scoresOpen, setScoresOpen] = useState(false);
	const [resultShown, setResultShown] = useState(false);
	const [choosing, setChoosing] = useState(false);
	const [choice, setChoice] = useState(0);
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

	const ginRules = familyRules(game, table.options, table.seats.length, "gin");
	if (!ginRules) {
		throw new Error("GinTable needs a gin game");
	}
	const rules = ginRules;
	const name = cards.games[game.id].name;
	const you = table.you;
	// A seat on autopilot offers no moves of its own.
	const autopilot = onAutopilot(table);
	const turn = ginTurn({ view, rules, you, selected, autopilot });
	const { live, mine, drawing, playing, layingOff, selection, singleCard } =
		turn;
	const knocker = view.knock ? seatName(cards, table, view.knock.seat) : "";

	// A rematch shows its own last hand again when that match ends.
	useEffect(() => {
		if (view.phase !== "finished") {
			setResultShown(false);
		}
	}, [view.phase]);

	// A selection belongs to one step of one turn.
	const step = playing ? "play" : layingOff ? "layoff" : "wait";
	// biome-ignore lint/correctness/useExhaustiveDependencies: clears when the step changes.
	useEffect(() => {
		setSelected([]);
		setChoosing(false);
	}, [step]);

	const fresh = useFreshCards(view.hand, mine, view.events);
	const meldMarks = ginMeldMarks(view.hand, rules);
	const handShown =
		sortBy === "melds"
			? groupGinHand(view.hand, rules)
			: sortCards(view.hand, "suit");

	const selectionKey = selection.join();
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the selection changes.
	useEffect(() => {
		const root = rootRef.current;
		if (root) {
			findMeldTarget(root)?.scrollIntoView({ block: "nearest" });
		}
	}, [selectionKey]);

	function tap(card: CardId) {
		if (playing) {
			// A turn ends on one card, so picking another replaces it.
			setSelected((current) => (current.includes(card) ? [] : [card]));
		} else if (layingOff) {
			setSelected((current) =>
				current.includes(card)
					? current.filter((item) => item !== card)
					: [...current, card],
			);
		}
	}

	function finishTurn(type: "discard" | "knock", chosen?: GinArrangement) {
		if (!singleCard) {
			return;
		}
		const melds = chosen?.melds.map((meld) => meld.cards);
		flights.playFrom(singleCard, findCard(document, singleCard), () =>
			controls.act(
				type === "knock" && melds
					? { type, card: singleCard, melds }
					: { type, card: singleCard },
			),
		);
		// A chosen knock keeps its picker and choice until the turn moves on,
		// so a refused one can be fixed and sent again.
		if (!chosen) {
			setSelected([]);
		}
	}

	function openChoice() {
		setChoice(0);
		setChoosing(true);
	}

	function layOff(meld: Meld, order: CardId[]) {
		flights.playFrom(order[0], findCard(document, order[0]), () =>
			controls.act({ type: "layOff", meldId: meld.id, cards: order }),
		);
		setSelected([]);
	}

	// Autopilot plays this seat, so there is nothing to tell the player to do.
	const hint = autopilot
		? null
		: ginHint(turn, view, {
				cards,
				fmt,
				serverErrors,
				knocker,
			});
	const meldKind = (meld: Meld) =>
		meld.kind === "set" ? cards.rummy.meldSet : cards.rummy.meldRun;

	const finished = view.phase === "finished";
	const handDone = view.phase === "handOver" || finished;
	const result = view.result;
	const breakdown = result ? ginScoreBreakdown(result, words) : null;
	const best = Math.max(...view.totals);
	const standings = view.totals
		.map((total, seat) => ({ total, seat }))
		.sort((a, b) => b.total - a.total);
	const handLabel = fmt(cards.gin.handLabel, {
		round: view.round,
		target: view.targetScore,
	});
	const limitNote = ginKnockLimitNote(view, words);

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
					<span className="seat-note hidden px-2 sm:block">{handLabel}</span>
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
								sortBy === "melds"
									? cards.table.sortBySuit
									: cards.gin.sortByMelds
							}
							onClick={() =>
								setSortBy((current) => (current === "melds" ? "suit" : "melds"))
							}
						>
							<ArrowDownUp className="h-4 w-4" aria-hidden="true" />
							<span>
								{sortBy === "melds"
									? cards.table.sortBySuit
									: cards.gin.sortByMelds}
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
					note={(seat) =>
						view.upcardPassed.includes(seat)
							? cards.gin.upcardPassedNote
							: view.scores.length > 0
								? plural(locale, view.totals[seat], cards.rummy.totalPoints)
								: " "
					}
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
										label: cards.gin.drawStock,
										run: () => controls.act({ type: "drawStock" }),
										pulse: true,
									}
								: undefined
						}
						discardAction={
							turn.canTakeDiscard && view.top
								? {
										label: fmt(cards.gin.takeDiscard, {
											card: cardName(view.top),
										}),
										run: () => controls.act({ type: "takeDiscard" }),
										pulse: true,
									}
								: undefined
						}
					/>
					<div className="meld-area">
						{view.knock === null ? (
							<p className="meld-empty">
								{handLabel}
								{limitNote ? (
									<>
										<br />
										<span data-testid="gin-knock-limit">{limitNote}</span>
									</>
								) : null}
							</p>
						) : null}
						{view.melds.map((meld) => {
							const order = ginLayoffOrder(turn, meld);
							const kind = meldKind(meld).toLowerCase();
							const faces = meldCardNames(cards, meld);
							const content = meld.cards.map((card, index) => (
								<PlayingCard
									key={card}
									card={card}
									label={order ? undefined : faces[index]}
								/>
							));
							return order ? (
								<ActionButton
									key={meld.id}
									className="meld"
									{...meldTargetAttr}
									{...zoneAttr(meldZone(meld.id))}
									aria-label={`${fmt(cards.gin.layOffOn, { kind })}: ${faces.join(", ")}`}
									pending={controls.pending}
									onClick={() => layOff(meld, order)}
								>
									{content}
								</ActionButton>
							) : (
								<section
									key={meld.id}
									className="meld"
									{...zoneAttr(meldZone(meld.id))}
									aria-label={`${fmt(cards.gin.knockerMelds, { name: knocker })}: ${meldKind(meld)}`}
								>
									{content}
								</section>
							);
						})}
						{view.knockerDeadwood.length > 0 ? (
							<section
								className="meld"
								data-deadwood="true"
								aria-label={fmt(cards.gin.knockerDeadwood, { name: knocker })}
							>
								{sortCards(view.knockerDeadwood, "suit").map((card) => (
									<PlayingCard key={card} card={card} label={cardName(card)} />
								))}
							</section>
						) : null}
					</div>
				</div>
			}
			status={
				<TurnStatus
					table={table}
					controls={controls}
					events={view.events}
					turn={view.turn}
					live={live}
					mine={mine}
					hint={
						hint ??
						(view.phase === "layoff" && !mine
							? fmt(cards.gin.layoffWait, {
									name: seatName(cards, table, view.turn),
								})
							: null)
					}
				>
					{turn.deadwood !== null ? (
						<span className="seat-note self-center px-2">
							{fmt(cards.gin.deadwood, { points: turn.deadwood })}
						</span>
					) : null}
					{turn.canBigGin ? (
						<ActionButton
							className="btn-gold"
							pending={controls.pending}
							onClick={() => {
								setSelected([]);
								controls.act({ type: "bigGin" });
							}}
						>
							{cards.gin.bigGin}
						</ActionButton>
					) : null}
					{turn.canKnock ? (
						<ActionButton
							className={turn.canBigGin ? "btn-ghost" : "btn-gold"}
							pending={controls.pending}
							onClick={() => finishTurn("knock")}
						>
							{turn.gin
								? cards.gin.goGin
								: fmt(cards.gin.knock, { deadwood: turn.knockDeadwood ?? 0 })}
						</ActionButton>
					) : null}
					{turn.arrangements.length > 1 ? (
						<button
							type="button"
							className="btn-ghost"
							disabled={controls.pending}
							onClick={openChoice}
						>
							{cards.gin.chooseMelds}
						</button>
					) : null}
					{turn.canPassUpcard ? (
						<button
							type="button"
							className="btn-ghost"
							disabled={controls.pending}
							onClick={() => controls.act({ type: "passUpcard" })}
						>
							{cards.gin.passUpcard}
						</button>
					) : null}
					{turn.canDiscard ? (
						<ActionButton
							className={turn.canKnock ? "btn-ghost" : "btn-gold"}
							pending={controls.pending}
							onClick={() => finishTurn("discard")}
						>
							{cards.gin.discardCard}
						</ActionButton>
					) : null}
					{layingOff ? (
						<ActionButton
							className="btn-gold"
							pending={controls.pending}
							onClick={() => controls.act({ type: "finishLayoff" })}
						>
							{cards.gin.finishLayoff}
						</ActionButton>
					) : null}
					{selection.length > 1 ? (
						<ActionButton className="btn-ghost" onClick={() => setSelected([])}>
							{cards.rummy.clearSelection}
						</ActionButton>
					) : null}
				</TurnStatus>
			}
			hand={
				<Hand
					cards={handShown}
					label={cards.table.handLabel}
					fresh={fresh}
					render={(card, style) => {
						const mark = meldMarks.get(card);
						return (
							<button
								type="button"
								className="hand-card"
								style={style}
								{...cardAttr(card)}
								data-meld={mark}
								aria-label={
									mark
										? `${cardName(card)}, ${fmt(cards.gin.inMeld, { n: mark })}`
										: cardName(card)
								}
								aria-pressed={selection.includes(card)}
								aria-disabled={!playing && !layingOff}
								data-selected={selection.includes(card)}
								data-new={fresh.has(card)}
								onClick={() => tap(card)}
							>
								<PlayingCard card={card} />
								{mark ? (
									<span className="meld-mark" aria-hidden="true">
										{mark}
									</span>
								) : null}
							</button>
						);
					}}
				/>
			}
			overlays={
				<>
					<Sheet
						open={choosing && turn.arrangements.length > 1}
						title={cards.gin.chooseMelds}
						onClose={() => setChoosing(false)}
					>
						<p className="mb-3 text-sm">{cards.gin.chooseMeldsHint}</p>
						<fieldset className="mb-4 flex flex-col gap-2">
							<legend className="sr-only">{cards.gin.chooseMelds}</legend>
							{turn.arrangements.map((arrangement, index) => (
								<label
									// biome-ignore lint/suspicious/noArrayIndexKey: the options are fixed while the sheet is open.
									key={index}
									className="mode-option"
								>
									<input
										type="radio"
										name="gin-arrangement"
										className="sr-only"
										checked={choice === index}
										disabled={controls.pending}
										onChange={() => setChoice(index)}
									/>
									<span className="mb-1 block text-xs font-semibold">
										{fmt(
											plural(locale, arrangement.points, cards.gin.arrangement),
											{ n: index + 1 },
										)}
									</span>
									<ShownHand
										shown={{
											melds: arrangement.melds.map((meld) => meld.cards),
											deadwood: arrangement.deadwood,
										}}
										deadwood={arrangement.points}
									/>
								</label>
							))}
						</fieldset>
						{controls.error ? (
							<p role="alert" className="status-hint mb-3">
								{controls.error}
							</p>
						) : null}
						<div className="sheet-foot">
							<button
								type="button"
								className="btn-gold w-full"
								disabled={controls.pending}
								onClick={() => finishTurn("knock", turn.arrangements[choice])}
							>
								{cards.gin.knockWithMelds}
							</button>
						</div>
					</Sheet>
					<Sheet
						open={scoresOpen}
						title={cards.rummy.scoresHeading}
						onClose={() => setScoresOpen(false)}
					>
						<p className="mb-3 text-sm font-semibold">{handLabel}</p>
						<ScoreBoard
							table={table}
							scores={view.scores}
							totals={view.totals}
							empty={cards.gin.noScores}
							totalLabel={cards.gin.scoreTotal}
						/>
						<p className="mt-3 text-sm text-[var(--ivory-muted)]">
							{fmt(cards.gin.firstTo, { target: view.targetScore })}
						</p>
					</Sheet>
					<Sheet
						open={handDone && !resultShown && result !== null}
						dismissable={finished}
						title={fmt(cards.gin.handOver, { round: view.round })}
						onClose={() => {
							if (finished) {
								setResultShown(true);
							}
						}}
					>
						{result ? (
							<>
								<p className="mb-3 text-base font-bold">
									{ginResultText(result, words, table)}
								</p>
								{breakdown ? (
									<p className="-mt-2 mb-3 text-sm text-[var(--ivory-muted)]">
										{breakdown}
									</p>
								) : null}
								<ul className="mb-4 flex flex-col gap-3">
									{result.shown.map((shown, seat) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: seats are fixed during a game.
										<li key={seat}>
											<p className="mb-1 text-xs font-semibold">
												{seatName(cards, table, seat)}
											</p>
											<ShownHand
												shown={shown}
												deadwood={result.deadwood[seat]}
												laidOff={result.laidOff}
											/>
										</li>
									))}
								</ul>
								{result.laidOff &&
								result.laidOff.length > 0 &&
								result.knocker !== null ? (
									<p className="mb-3 text-xs">
										{fmt(cards.gin.laidOffLegend, {
											name: seatName(cards, table, result.knocker),
										})}
									</p>
								) : null}
								<div className="mb-4">
									<ScoreBoard
										table={table}
										scores={view.scores}
										totals={view.totals}
										empty={cards.gin.noScores}
										totalLabel={cards.gin.scoreTotal}
									/>
								</div>
							</>
						) : null}
						{!finished && you === null ? (
							<p className="status-hint sheet-foot">
								{cards.gin.waitingNextHand}
							</p>
						) : (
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
										: fmt(cards.gin.nextHand, { round: view.round + 1 })}
								</ActionButton>
							</div>
						)}
					</Sheet>
					{finished && resultShown ? (
						<EndOverlay
							table={table}
							winners={view.winners}
							controls={controls}
							title={
								you !== null && view.winners.includes(you)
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
										className="flex justify-between gap-3 rounded-md px-2 py-1.5"
										style={
											total === best
												? { background: "rgba(230,192,106,.16)" }
												: undefined
										}
									>
										<span className="truncate font-semibold">
											{seatName(cards, table, seat)}
										</span>
										<span>
											{plural(
												locale,
												total,
												view.bonuses
													? cards.gin.handPointsTotal
													: cards.rummy.totalPoints,
											)}
										</span>
									</li>
								))}
							</ol>
							{view.bonuses ? (
								<BonusBreakdown
									bonuses={view.bonuses}
									totals={view.totals}
									table={table}
								/>
							) : null}
						</EndOverlay>
					) : null}
				</>
			}
		/>
	);
}
