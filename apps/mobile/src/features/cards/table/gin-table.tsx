/** A table for Gin Rummy: two players, melds kept in hand until someone knocks. */
import type { CardId } from "@arcadeclub/core/cards/deck";
import { type CardGame, familyRules } from "@arcadeclub/core/cards/engine";
import type { GinArrangement, GinView } from "@arcadeclub/core/cards/gin";
import type { Meld } from "@arcadeclub/core/cards/melds";
import {
	cardName,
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
import { useEffect, useMemo, useRef, useState } from "react";
import {
	type HostInstance,
	Pressable,
	ScrollView,
	type ScrollViewInstance,
	StyleSheet,
	useWindowDimensions,
	View,
} from "react-native";
import { haptics } from "../../../feedback/haptics";
import { fmt, plural, useI18n } from "../../../i18n";
import { cardColors, metrics, radius, spacing } from "../../../theme";
import { Icon } from "../../../ui/icon";
import { Sheet } from "../../../ui/sheet";
import { AppText } from "../../../ui/text";
import { useCardWords } from "../deck/use-card-words";
import { FeltText, TableButton } from "./felt-ui";
import { useFlights } from "./flights";
import { GinMeldChoice } from "./gin-meld-choice";
import { Hand } from "./hand";
import { DeadwoodView, Fan, MeldView } from "./melds";
import { Piles } from "./piles";
import { EndPanel, TablePanel } from "./result-panel";
import { ScoreBoard } from "./score-board";
import { SeatRow } from "./seat-row";
import { EventTicker, TableFrame } from "./table-frame";
import type { CardTableBundle, CardTableControls } from "./use-card-table";
import { useFreshCards } from "./use-fresh-cards";

type Sort = "melds" | "suit";

const REVEAL_CARD = 34;
const REVEAL_STEP = 19;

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
	const { t, locale } = useI18n();
	const cards = t.games.cards;
	const words = useCardWords();
	const { width: screen } = useWindowDimensions();
	const [selected, setSelected] = useState<CardId[]>([]);
	const [sortBy, setSortBy] = useState<Sort>("melds");
	const [scoresOpen, setScoresOpen] = useState(false);
	const [resultShown, setResultShown] = useState(false);
	const [choosing, setChoosing] = useState(false);
	const [choice, setChoice] = useState(0);
	const meldScroller = useRef<ScrollViewInstance>(null);
	const meldTops = useRef(new Map<number, number>());
	const melds = view.melds;
	const meldCard = useMemo(
		() => (id: number) => melds.find((m) => m.id === id)?.cards[0] ?? null,
		[melds],
	);
	const flights = useFlights(
		view.events,
		table.you,
		table.seats.length,
		meldCard,
	);

	const rules = familyRules(game, table.options, table.seats.length, "gin");
	if (!rules) {
		throw new Error("GinTable needs a gin game");
	}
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
		if (view.phase !== "finished") setResultShown(false);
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

	// A lay-off target can sit below the fold.
	const targetId = melds.find((meld) => ginLayoffOrder(turn, meld))?.id;
	useEffect(() => {
		const y =
			targetId === undefined ? undefined : meldTops.current.get(targetId);
		if (y !== undefined) {
			meldScroller.current?.scrollTo({ y: Math.max(0, y - spacing.sm) });
		}
	}, [targetId]);

	const scoresAction = useMemo(
		() => [
			{
				label: cards.rummy.scoresButton,
				ios: "list.number" as const,
				android: "format_list_numbered" as const,
				onPress: () => setScoresOpen(true),
				testID: "cards-scores",
			},
		],
		[cards.rummy.scoresButton],
	);

	function tap(card: CardId, element: HostInstance) {
		if (!playing && !layingOff) return false;
		// The flight leaves from where the card is now, whichever card it turns out to be.
		flights.noteOrigin(card, element);
		haptics.selectionChanged();
		setSelected((current) =>
			current.includes(card)
				? current.filter((item) => item !== card)
				: // A turn ends on one card, so picking another replaces it.
					playing
					? [card]
					: [...current, card],
		);
		return true;
	}

	function finishTurn(type: "discard" | "knock", chosen?: GinArrangement) {
		if (!singleCard) return;
		haptics.moveMade();
		const melds = chosen?.melds.map((meld) => meld.cards);
		controls.act(
			type === "knock" && melds
				? { type, card: singleCard, melds }
				: { type, card: singleCard },
		);
		// A chosen knock keeps its picker and choice until the turn moves on,
		// so a refused one can be fixed and sent again.
		if (!chosen) setSelected([]);
	}

	function layOff(meld: Meld, order: CardId[]) {
		haptics.moveMade();
		controls.act({ type: "layOff", meldId: meld.id, cards: order });
		setSelected([]);
	}

	// Autopilot plays this seat, so there is nothing to tell the player to do.
	const hint =
		(autopilot
			? null
			: ginHint(turn, view, {
					cards,
					fmt,
					serverErrors: t.serverErrors,
					knocker,
				})) ??
		(view.phase === "layoff" && !mine
			? fmt(cards.gin.layoffWait, { name: seatName(cards, table, view.turn) })
			: null);

	const meldKind = (meld: Meld) =>
		meld.kind === "set" ? cards.rummy.meldSet : cards.rummy.meldRun;

	const finished = view.phase === "finished";
	const bonuses = view.bonuses;
	const handDone = view.phase === "handOver" || finished;
	const result = view.result;
	const breakdown = result ? ginScoreBreakdown(result, words) : null;
	const best = Math.max(...view.totals);
	const standings = view.totals
		.map((total, seat) => ({ total, seat }))
		.sort((a, b) => b.total - a.total);
	const pileWidth = Math.round(Math.min(70, Math.max(52, screen * 0.14)));
	const meldCardWidth = Math.round(Math.min(52, Math.max(38, screen * 0.11)));
	const handLabel = fmt(cards.gin.handLabel, {
		round: view.round,
		target: view.targetScore,
	});
	const limitNote = ginKnockLimitNote(view, words);

	const turnText = !live
		? null
		: mine
			? cards.table.yourTurn
			: fmt(cards.table.theirTurn, {
					name: seatName(cards, table, view.turn),
				});

	return (
		<TableFrame
			game={game}
			table={table}
			name={name}
			turn={turnText}
			events={view.events}
			mine={mine}
			zones={flights.zones}
			error={controls.error}
			flightLayer={flights.layer}
			headerActions={scoresAction}
			seats={
				<SeatRow
					table={table}
					handCounts={view.handCounts}
					turn={live ? view.turn : null}
					flash={flights.flash}
					zones={flights.zones}
					controls={controls}
					note={(seat) =>
						view.upcardPassed.includes(seat)
							? cards.gin.upcardPassedNote
							: view.scores.length > 0
								? plural(locale, view.totals[seat], cards.rummy.totalPoints)
								: ""
					}
				/>
			}
			center={
				<View style={styles.board}>
					<View style={styles.boardTop}>
						<Piles
							width={pileWidth}
							stockCount={view.stockCount}
							top={view.top}
							underTop={view.underTop}
							landing={flights.landing}
							zones={flights.zones}
							stockAction={
								drawing
									? {
											label: cards.gin.drawStock,
											run: () => {
												haptics.valueEntered();
												controls.act({ type: "drawStock" });
											},
											pulse: true,
										}
									: undefined
							}
							discardAction={
								turn.canTakeDiscard && view.top
									? {
											label: fmt(cards.gin.takeDiscard, {
												card: cardName(cards, view.top),
											}),
											run: () => {
												haptics.valueEntered();
												controls.act({ type: "takeDiscard" });
											},
											pulse: true,
										}
									: undefined
							}
						/>
						<View style={styles.boardSide}>
							<FeltText variant="label" muted testID="cards-round">
								{handLabel.toUpperCase()}
							</FeltText>
							{limitNote && view.knock === null ? (
								<FeltText
									variant="caption"
									style={styles.limitNote}
									testID="cards-knock-limit"
								>
									{limitNote}
								</FeltText>
							) : null}
							{you !== null ? (
								<Pressable
									accessibilityRole="button"
									accessibilityLabel={
										sortBy === "melds"
											? cards.table.sortBySuit
											: cards.gin.sortByMelds
									}
									onPress={() => {
										haptics.selectionChanged();
										setSortBy((current) =>
											current === "melds" ? "suit" : "melds",
										);
									}}
									testID="cards-sort"
									style={styles.sort}
								>
									<Icon
										ios="arrow.up.arrow.down"
										android="swap_vert"
										size={14}
										color={cardColors.ivory}
									/>
									<FeltText variant="caption" numberOfLines={1}>
										{sortBy === "melds"
											? cards.table.sortBySuit
											: cards.gin.sortByMelds}
									</FeltText>
								</Pressable>
							) : null}
						</View>
					</View>
					<ScrollView
						ref={meldScroller}
						style={styles.melds}
						contentContainerStyle={styles.meldsContent}
						testID="cards-melds"
					>
						{view.melds.map((meld) => {
							const order = ginLayoffOrder(turn, meld);
							const kind = meldKind(meld).toLowerCase();
							const faces = meldCardNames(cards, meld).join(", ");
							return (
								<MeldView
									key={meld.id}
									meld={meld}
									cardWidth={meldCardWidth}
									zones={flights.zones}
									target={order !== null}
									label={
										order
											? `${fmt(cards.gin.layOffOn, { kind })}: ${faces}`
											: `${fmt(cards.gin.knockerMelds, { name: knocker })}: ${meldKind(meld)}: ${faces}`
									}
									onPress={() => {
										if (order) layOff(meld, order);
									}}
									onLayoutY={(y) => meldTops.current.set(meld.id, y)}
								/>
							);
						})}
						{view.knockerDeadwood.length > 0 ? (
							<DeadwoodView
								cards={sortCards(view.knockerDeadwood, "suit")}
								cardWidth={meldCardWidth}
								label={`${fmt(cards.gin.knockerDeadwood, { name: knocker })}: ${view.knockerDeadwood
									.map((card) => cardName(cards, card))
									.join(", ")}`}
							/>
						) : null}
					</ScrollView>
				</View>
			}
			status={
				<>
					<FeltText
						variant="heading"
						numberOfLines={1}
						style={mine ? styles.mine : null}
						testID="cards-turn"
					>
						{turnText ?? " "}
					</FeltText>
					<FeltText
						variant="secondary"
						numberOfLines={2}
						style={styles.hint}
						testID="cards-hint"
					>
						{hint ?? " "}
					</FeltText>
					{turn.deadwood !== null ? (
						<FeltText variant="caption" muted testID="cards-deadwood">
							{fmt(cards.gin.deadwood, { points: turn.deadwood })}
						</FeltText>
					) : null}
					<EventTicker events={view.events} table={table} />
					<View style={styles.actions}>
						{onAutopilot(table) ? null : (
							<>
								{turn.canBigGin ? (
									<TableButton
										label={cards.gin.bigGin}
										disabled={controls.pending}
										onPress={() => {
											haptics.moveMade();
											setSelected([]);
											controls.act({ type: "bigGin" });
										}}
										testID="cards-big-gin"
									/>
								) : null}
								{turn.canKnock ? (
									<TableButton
										ghost={turn.canBigGin}
										label={
											turn.gin
												? cards.gin.goGin
												: fmt(cards.gin.knock, {
														deadwood: turn.knockDeadwood ?? 0,
													})
										}
										disabled={controls.pending}
										onPress={() => finishTurn("knock")}
										testID="cards-knock"
									/>
								) : null}
								{turn.arrangements.length > 1 ? (
									<TableButton
										ghost
										label={cards.gin.chooseMelds}
										disabled={controls.pending}
										onPress={() => {
											setChoice(0);
											setChoosing(true);
										}}
										testID="cards-choose-melds"
									/>
								) : null}
								{turn.canPassUpcard ? (
									<TableButton
										ghost
										label={cards.gin.passUpcard}
										disabled={controls.pending}
										onPress={() => {
											haptics.valueEntered();
											controls.act({ type: "passUpcard" });
										}}
										testID="cards-pass-upcard"
									/>
								) : null}
								{turn.canDiscard ? (
									<TableButton
										ghost={turn.canKnock}
										label={cards.gin.discardCard}
										disabled={controls.pending}
										onPress={() => finishTurn("discard")}
										testID="cards-discard-action"
									/>
								) : null}
								{layingOff ? (
									<TableButton
										label={cards.gin.finishLayoff}
										disabled={controls.pending}
										onPress={() => {
											haptics.moveMade();
											controls.act({ type: "finishLayoff" });
										}}
										testID="cards-finish-layoff"
									/>
								) : null}
								{selection.length > 1 ? (
									<TableButton
										ghost
										label={cards.rummy.clearSelection}
										onPress={() => setSelected([])}
										testID="cards-clear"
									/>
								) : null}
							</>
						)}
						{onAutopilot(table) && you !== null ? (
							<TableButton
								label={cards.table.autopilotBack}
								onPress={() => controls.setAutopilot(you, false)}
								testID="cards-autopilot-back"
							/>
						) : null}
					</View>
				</>
			}
			hand={
				<Hand
					cards={handShown}
					handSize={view.hand.length}
					fresh={fresh}
					zones={flights.zones}
					stateOf={(card) => {
						const meld = meldMarks.get(card);
						return {
							selected: selection.includes(card),
							disabled: !playing && !layingOff,
							mark: meld
								? { value: meld, label: fmt(cards.gin.inMeld, { n: meld }) }
								: undefined,
						};
					}}
					onTap={tap}
				/>
			}
			overlays={
				<>
					{handDone && result && !(finished && resultShown) ? (
						<TablePanel
							title={fmt(cards.gin.handOver, { round: view.round })}
							testID="cards-round-over"
							foot={
								!finished && you === null ? (
									<FeltText variant="secondary" muted style={styles.center}>
										{cards.gin.waitingNextHand}
									</FeltText>
								) : (
									<TableButton
										label={
											finished
												? cards.rummy.seeResult
												: fmt(cards.gin.nextHand, { round: view.round + 1 })
										}
										disabled={controls.pending}
										onPress={() =>
											finished
												? setResultShown(true)
												: controls.act({ type: "nextRound" })
										}
										testID="cards-next-round"
									/>
								)
							}
						>
							<FeltText variant="body" style={styles.center}>
								{ginResultText(result, words, table)}
							</FeltText>
							{breakdown ? (
								<FeltText
									variant="caption"
									muted
									style={styles.center}
									testID="gin-score-breakdown"
								>
									{breakdown}
								</FeltText>
							) : null}
							{result.shown.map((shown, seat) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: seats are fixed during a game.
								<View key={seat} style={styles.revealed}>
									<FeltText variant="caption" muted numberOfLines={1}>
										{[
											seatName(cards, table, seat),
											plural(
												locale,
												result.deadwood[seat],
												cards.gin.deadwoodPoints,
											),
										].join(" · ")}
									</FeltText>
									<View style={styles.revealedCards}>
										{shown.melds.map((meld) => (
											<Fan
												key={meld.join()}
												cards={meld}
												width={REVEAL_CARD}
												step={REVEAL_STEP}
												laidOff={result.laidOff}
											/>
										))}
										{shown.deadwood.length > 0 ? (
											<DeadwoodView
												cards={sortCards(shown.deadwood, "suit")}
												cardWidth={REVEAL_CARD}
												label={plural(
													locale,
													result.deadwood[seat],
													cards.gin.deadwoodPoints,
												)}
											/>
										) : null}
									</View>
								</View>
							))}
							{result.laidOff &&
							result.laidOff.length > 0 &&
							result.knocker !== null ? (
								<FeltText variant="caption" muted style={styles.center}>
									{fmt(cards.gin.laidOffLegend, {
										name: seatName(cards, table, result.knocker),
									})}
								</FeltText>
							) : null}
							<ScoreBoard
								table={table}
								scores={view.scores}
								totals={view.totals}
								empty={cards.gin.noScores}
								totalLabel={cards.gin.scoreTotal}
								onFelt
							/>
						</TablePanel>
					) : null}
					{finished && resultShown ? (
						<EndPanel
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
							<FeltText variant="caption" muted style={styles.center}>
								{fmt(cards.gin.firstTo, { target: view.targetScore })}
							</FeltText>
							{standings.map(({ total, seat }) => (
								<View
									key={seat}
									style={[styles.standing, total === best && styles.best]}
								>
									<FeltText variant="body" numberOfLines={1} style={styles.who}>
										{seatName(cards, table, seat)}
									</FeltText>
									<FeltText variant="body">
										{plural(
											locale,
											total,
											bonuses
												? cards.gin.handPointsTotal
												: cards.rummy.totalPoints,
										)}
									</FeltText>
								</View>
							))}
							{bonuses ? (
								<View style={styles.bonuses} testID="cards-match-bonuses">
									<FeltText variant="label" muted>
										{cards.gin.bonusHeading.toUpperCase()}
									</FeltText>
									{view.totals.map((total, seat) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: seats are fixed during a game.
										<View key={seat} style={styles.bonusSeat}>
											<FeltText variant="body" numberOfLines={1}>
												{seatName(cards, table, seat)}
											</FeltText>
											{ginBonusRows(bonuses, total, seat, words).map((row) => (
												<View key={row.label} style={styles.bonusRow}>
													<FeltText
														variant={row.final ? "body" : "secondary"}
														style={styles.who}
													>
														{row.label}
													</FeltText>
													<FeltText variant={row.final ? "body" : "secondary"}>
														{row.value}
													</FeltText>
												</View>
											))}
										</View>
									))}
								</View>
							) : null}
						</EndPanel>
					) : null}
					<GinMeldChoice
						open={choosing && turn.arrangements.length > 1}
						arrangements={turn.arrangements}
						choice={choice}
						onChoose={setChoice}
						onKnock={() => finishTurn("knock", turn.arrangements[choice])}
						onClose={() => setChoosing(false)}
						pending={controls.pending}
						error={controls.error}
					/>
					<Sheet
						open={scoresOpen}
						title={cards.rummy.scoresHeading}
						onClose={() => setScoresOpen(false)}
					>
						<AppText variant="secondary">{handLabel}</AppText>
						<ScoreBoard
							table={table}
							scores={view.scores}
							totals={view.totals}
							empty={cards.gin.noScores}
							totalLabel={cards.gin.scoreTotal}
						/>
						<AppText variant="secondary">
							{fmt(cards.gin.firstTo, { target: view.targetScore })}
						</AppText>
					</Sheet>
				</>
			}
		/>
	);
}

const styles = StyleSheet.create({
	board: { flex: 1, minHeight: 0, gap: spacing.xs },
	boardTop: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: spacing.md,
		paddingHorizontal: spacing.lg,
	},
	boardSide: { flexShrink: 1, alignItems: "flex-end", gap: spacing.sm },
	limitNote: { textAlign: "right" },
	sort: {
		minHeight: metrics.hitTarget,
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.xs,
		paddingHorizontal: spacing.md,
		borderRadius: radius.pill,
		backgroundColor: cardColors.chip,
		borderWidth: 1,
		borderColor: cardColors.ivoryLine,
	},
	melds: { flex: 1, minHeight: 0 },
	meldsContent: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: spacing.sm,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	mine: { color: cardColors.gold },
	hint: { textAlign: "center", minHeight: 20 },
	center: { textAlign: "center" },
	actions: {
		flexDirection: "row",
		flexWrap: "wrap",
		justifyContent: "center",
		gap: spacing.sm,
		minHeight: metrics.hitTarget,
		marginTop: spacing.xs,
	},
	revealed: { gap: spacing.xs },
	revealedCards: {
		flexDirection: "row",
		flexWrap: "wrap",
		alignItems: "center",
		gap: spacing.sm,
	},
	standing: {
		flexDirection: "row",
		justifyContent: "space-between",
		gap: spacing.md,
		paddingHorizontal: spacing.sm,
		paddingVertical: spacing.xs,
		borderRadius: radius.sm,
	},
	best: { backgroundColor: cardColors.goldSoft },
	bonuses: { gap: spacing.sm, marginTop: spacing.sm },
	bonusSeat: { gap: spacing.xxs },
	bonusRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		gap: spacing.md,
	},
	who: { flexShrink: 1 },
});
