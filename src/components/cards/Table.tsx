import type { CardId } from "@arcadeclub/core/cards/deck";
import {
	CARD_BOT_STRENGTH_GAMES,
	type CardGame,
} from "@arcadeclub/core/cards/engine";
import type { CardEvent } from "@arcadeclub/core/cards/events";
import {
	cardNewsSince,
	cardTilt,
	latestEventText,
	nextFreshCards,
	onAutopilot,
	opponentOrder,
	seatName,
	startFreshCards,
} from "@arcadeclub/core/cards/table-view";
import { buildInviteUrl } from "@arcadeclub/core/sessions";
import { seatIsSilent } from "@arcadeclub/core/table-engine";
import { Bot, MoreHorizontal, ScrollText } from "lucide-react";
import {
	type CSSProperties,
	type ReactNode,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { FullscreenGameShell } from "#/components/games/FullscreenGameShell";
import { Toast } from "#/components/games/Toast";
import { Avatar } from "#/components/profile/Avatar";
import { ActionButton, FOCUS_HOME } from "#/components/table/ActionButton";
import { TableAnnouncer } from "#/components/table/TableAnnouncer";
import { useBotStrengthLabel } from "#/lib/games/bot-strength-label";
import { usePresenceNow } from "#/lib/games/use-presence-now";
import { fmt, plural, useI18n, useMessages } from "#/lib/i18n";
import { CardCrumbs, Sheet } from "./Chrome";
import { CardSprite, PlayingCard, useCardName } from "./PlayingCard";
import { RulesSheet } from "./RulesSheet";
import type { CardTableBundle, CardTableControls } from "./useCardTable";
import { useCardWords } from "./useCardWords";
import { findCard, findCardFace, seatZone, zoneAttr } from "./zones";

const FAN_SLOTS = [0, 1, 2, 3, 4];

const SEAT_TONES = [
	["#3f6fd8", "#1d2f6b"],
	["#d0713a", "#7a2f12"],
	["#3aa17e", "#0f4c38"],
	["#a858c9", "#512368"],
	["#c9a233", "#6e5310"],
	["#d0506f", "#6c1730"],
	["#3a9fc4", "#104d66"],
	["#8d8fa3", "#3b3c4e"],
];

/** The opponents around the top of the table. */
export function SeatRow({
	table,
	handCounts,
	turn,
	flash,
	note,
	shown,
	onCatch,
	controls,
}: {
	table: CardTableBundle;
	handCounts: readonly number[];
	turn: number | null;
	flash: number | null;
	/** Family-specific line under a name, such as a running score. */
	note?: (seat: number) => ReactNode;
	/** An opponent's cards when they are played face up, as marks and a spoken form. */
	shown?: (seat: number) => { text: string; label: string } | null;
	onCatch?: { seat: number; run: () => void };
	controls: CardTableControls;
}) {
	const { locale } = useI18n();
	const cards = useMessages().games.cards;
	const [menuSeat, setMenuSeat] = useState<number | null>(null);
	const now = usePresenceNow();

	const you = table.you;
	const order = opponentOrder(table);

	return (
		<>
			<ul
				className="seat-row"
				data-dense={order.length > 4}
				style={{ "--seats": order.length } as CSSProperties}
			>
				{order.map((seat, position) => {
					const entry = table.seats[seat];
					const name = seatName(cards, table, seat);
					const human = entry.botIndex === null;
					const silent = seatIsSilent(entry, now);
					const canManage =
						you !== null &&
						human &&
						!entry.autopilot &&
						(table.isHost || silent);
					const centred = (position + 0.5) / order.length;
					const arc = (2 * centred - 1) ** 2;
					const [toneA, toneB] = SEAT_TONES[seat % SEAT_TONES.length];
					const count = handCounts[seat] ?? 0;
					return (
						<li
							key={seat}
							className="seat"
							{...zoneAttr(seatZone(seat))}
							data-active={turn === seat}
							data-offline={silent}
							data-flash={flash === seat}
							style={{ "--arc": arc } as CSSProperties}
						>
							<div
								className="seat-disc"
								style={
									{ "--seat-a": toneA, "--seat-b": toneB } as CSSProperties
								}
							>
								<span className="seat-fan" aria-hidden="true">
									{FAN_SLOTS.slice(0, Math.min(count, FAN_SLOTS.length)).map(
										(index) => (
											<span
												key={index}
												style={
													{
														"--i": index,
														"--fan": Math.min(count, FAN_SLOTS.length),
													} as CSSProperties
												}
												className="seat-fan-card"
											>
												<PlayingCard card={null} />
											</span>
										),
									)}
								</span>
								{entry.autopilot && human ? (
									<Bot className="h-1/2 w-1/2" aria-hidden="true" />
								) : (
									<Avatar
										name={name}
										avatar={entry.avatar}
										hue={entry.hue}
										size={48}
										className="h-full w-full"
									/>
								)}
								<span className="seat-count">
									<span className="sr-only">
										{plural(locale, count, cards.table.cardsLeft)}
									</span>
									<span aria-hidden="true">{count}</span>
								</span>
							</div>
							<p className="seat-name">{name}</p>
							{silent ? (
								<p className="seat-note">{cards.table.offline}</p>
							) : note?.(seat) ? (
								<p className="seat-note">{note(seat)}</p>
							) : null}
							{shown?.(seat)?.text ? (
								<p
									className="seat-note seat-cards"
									role="img"
									aria-label={shown(seat)?.label}
								>
									{shown(seat)?.text}
								</p>
							) : null}
							{onCatch?.seat === seat ? (
								<button
									type="button"
									className="catch-btn"
									onClick={onCatch.run}
								>
									{fmt(cards.shedding.catch, { name })}
								</button>
							) : null}
							{canManage ? (
								<button
									type="button"
									className="seat-manage"
									aria-label={fmt(cards.table.seatMenu, { name })}
									onClick={() => setMenuSeat(seat)}
								>
									<MoreHorizontal className="h-4 w-4" />
								</button>
							) : null}
						</li>
					);
				})}
			</ul>
			<Sheet
				open={menuSeat !== null}
				title={
					menuSeat === null
						? ""
						: fmt(cards.table.seatMenu, {
								name: seatName(cards, table, menuSeat),
							})
				}
				onClose={() => setMenuSeat(null)}
			>
				{menuSeat === null ? null : (
					<button
						type="button"
						className="btn-gold w-full"
						onClick={() => {
							controls.setAutopilot(menuSeat, true);
							setMenuSeat(null);
						}}
					>
						{fmt(cards.table.autopilotOn, {
							name: seatName(cards, table, menuSeat),
						})}
					</button>
				)}
			</Sheet>
		</>
	);
}

/** The stock and the discard pile. Either can be a button when it is yours to take. */
export function Piles({
	stockCount,
	top,
	underTop,
	landing,
	stockAction,
	discardAction,
	pending = false,
	children,
}: {
	stockCount: number;
	top: CardId | null;
	underTop: readonly CardId[];
	landing: boolean;
	stockAction?: { label: string; run: () => void; pulse?: boolean };
	discardAction?: { label: string; run: () => void; pulse?: boolean };
	/** A move is on its way to the server. */
	pending?: boolean;
	children?: ReactNode;
}) {
	const { locale } = useI18n();
	const cards = useMessages().games.cards;
	const cardName = useCardName();
	const countLabel = plural(locale, stockCount, cards.table.stockCount);
	const stockFace = (
		<>
			{stockCount > 2 ? <PlayingCard card={null} /> : null}
			{stockCount > 1 ? <PlayingCard card={null} /> : null}
			{stockCount > 0 ? (
				<PlayingCard card={null} />
			) : (
				<span className="pile-empty" />
			)}
			<span className="pile-count">{countLabel}</span>
		</>
	);
	const discardFace = (
		<>
			{top === null ? <span className="pile-empty" /> : null}
			{underTop.map((card) => (
				<TiltedCard key={card} card={card} />
			))}
			{top ? <TiltedCard key={top} card={top} label={cardName(top)} /> : null}
		</>
	);
	return (
		<div className="piles">
			{children}
			{stockAction ? (
				<ActionButton
					className="pile pile-stock"
					{...zoneAttr("stock")}
					data-pulse={stockAction.pulse}
					aria-label={`${stockAction.label}. ${countLabel}`}
					pending={pending}
					onClick={stockAction.run}
				>
					{stockFace}
				</ActionButton>
			) : (
				<div
					className="pile pile-stock"
					{...zoneAttr("stock")}
					role="img"
					aria-label={`${cards.table.stock}: ${countLabel}`}
				>
					{stockFace}
				</div>
			)}
			{discardAction ? (
				<ActionButton
					className="pile"
					{...zoneAttr("discard")}
					data-landing={landing}
					data-pulse={discardAction.pulse}
					aria-label={discardAction.label}
					pending={pending}
					onClick={discardAction.run}
				>
					{discardFace}
				</ActionButton>
			) : (
				<section
					className="pile"
					{...zoneAttr("discard")}
					data-landing={landing}
					aria-label={cards.table.discard}
				>
					{discardFace}
				</section>
			)}
		</div>
	);
}

function TiltedCard({ card, label }: { card: CardId; label?: string }) {
	return (
		<span
			className="pile-card"
			style={{ transform: `rotate(${cardTilt(card)}deg)` }}
		>
			<PlayingCard card={card} label={label} />
		</span>
	);
}

function AutopilotBack({
	controls,
	seat,
}: {
	controls: CardTableControls;
	seat: number;
}) {
	const cards = useMessages().games.cards;
	return (
		<ActionButton
			className="btn-gold"
			pending={controls.pending}
			onClick={() => controls.setAutopilot(seat, false)}
		>
			{cards.table.autopilotBack}
		</ActionButton>
	);
}

const NO_CARDS: ReadonlySet<CardId> = new Set();

/** From here on a phone shows smaller cards rather than a hand to scroll. */
const MANY_CARDS = 12;
/** Room left beside a card scrolled into view, clear of the hand's edge fade. */
const FRESH_CARD_MARGIN = 24;

/** The cards that just arrived in this hand; see `nextFreshCards`. */
export function useFreshCards(
	hand: readonly CardId[],
	mine: boolean,
	events: readonly CardEvent[],
) {
	const memory = useRef(startFreshCards(mine));
	const [fresh, setFresh] = useState(NO_CARDS);

	useEffect(() => {
		memory.current = nextFreshCards(memory.current, hand, mine, events);
		const next = memory.current.fresh;
		setFresh((current) =>
			next.length === current.size && next.every((card) => current.has(card))
				? current
				: new Set(next),
		);
	}, [hand, mine, events]);

	return fresh;
}

/** Cards laid out to fill the width, overlapping only as much as they must. */
export function Hand({
	cards: hand,
	label,
	fresh,
	render,
}: {
	cards: readonly CardId[];
	label: string;
	/** Scrolled to on arrival: in a hand that scrolls, a draw can land out of sight. */
	fresh: ReadonlySet<CardId>;
	render: (
		card: CardId,
		style: CSSProperties,
		ref: { index: number; total: number },
	) => ReactNode;
}) {
	const scroller = useRef<HTMLUListElement>(null);
	const [metrics, setMetrics] = useState({ width: 0, card: 80 });
	const many = hand.length >= MANY_CARDS;

	// biome-ignore lint/correctness/useExhaustiveDependencies: `many` changes the card size being measured.
	useLayoutEffect(() => {
		const element = scroller.current;
		if (!element) {
			return;
		}
		const measure = () => {
			const style = getComputedStyle(element);
			const padding =
				Number.parseFloat(style.paddingLeft) +
				Number.parseFloat(style.paddingRight);
			const card = findCardFace(element)?.offsetWidth ?? 80;
			setMetrics({ width: element.clientWidth - padding, card });
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [many]);

	useEffect(() => {
		const list = scroller.current;
		const newest = [...fresh].at(-1);
		const card = newest && list && findCard(list, newest);
		if (!list || !card) {
			return;
		}
		const { left, right } = card.getBoundingClientRect();
		const bounds = list.getBoundingClientRect();
		const past =
			left < bounds.left
				? left - bounds.left - FRESH_CARD_MARGIN
				: right > bounds.right
					? right - bounds.right + FRESH_CARD_MARGIN
					: 0;
		list.scrollBy({ left: past });
	}, [fresh]);

	// The card that has focus. Playing it unmounts it, which would drop focus to
	// the page, so the card that takes its place (or the hand) gets focus instead.
	const focused = useRef<{
		card: CardId;
		index: number;
		element: Element;
	} | null>(null);
	useLayoutEffect(() => {
		const list = scroller.current;
		const last = focused.current;
		if (!list || !last || hand.includes(last.card)) {
			return;
		}
		focused.current = null;
		const active = document.activeElement;
		if (active && active !== document.body) {
			return;
		}
		const slot = list.children[Math.min(last.index, hand.length - 1)];
		const next = slot?.querySelector<HTMLElement>("button, [tabindex]");
		(next ?? list).focus();
	}, [hand]);

	const total = hand.length;
	// Wide enough to hit with a thumb: past this the hand scrolls instead of squeezing.
	const minStep = Math.max(30, metrics.card * 0.3);
	const ideal = metrics.card + 6;
	const fit = total > 1 ? (metrics.width - metrics.card) / (total - 1) : ideal;
	const step = Math.max(minStep, Math.min(ideal, fit));
	const overlap = step - metrics.card;
	const fanned = fit >= minStep && total > 1;
	const spread = Math.min(2.2, 22 / Math.max(total, 1));

	return (
		<div className="hand-wrap" {...zoneAttr("hand")} data-many={many}>
			<ul
				ref={scroller}
				className="hand"
				data-scrolls={total > 1 && !fanned}
				aria-label={label}
				tabIndex={-1}
				style={{ "--overlap": `${overlap}px` } as CSSProperties}
				onFocus={(event) => {
					const slot = (event.target as HTMLElement).closest("li");
					const index = slot
						? Array.prototype.indexOf.call(event.currentTarget.children, slot)
						: -1;
					focused.current =
						index >= 0 && hand[index]
							? { card: hand[index], index, element: event.target }
							: null;
				}}
				onBlur={(event) => {
					// Leaving a card that is still there forgets it; losing focus to its unmount does not.
					const from = event.target;
					window.setTimeout(() => {
						if (from.isConnected && from === document.activeElement) {
							return;
						}
						if (from.isConnected && focused.current?.element === from) {
							focused.current = null;
						}
					});
				}}
			>
				{hand.map((card, index) => {
					const middle = (total - 1) / 2;
					const offset = index - middle;
					return (
						<li key={card} className="contents">
							{render(
								card,
								{
									"--tilt": fanned ? `${offset * spread}deg` : "0deg",
									"--dip":
										fanned && middle > 0
											? ((offset / middle) ** 2 - 1) * 12
											: 0,
								} as CSSProperties,
								{ index, total },
							)}
						</li>
					);
				})}
			</ul>
		</div>
	);
}

/**
 * Whose turn it is, what to do about it, the latest event, and the moves the
 * player can make (`children`), ending with taking back an autopiloted seat.
 */
export function TurnStatus({
	table,
	controls,
	events,
	turn,
	live,
	mine,
	hint,
	children,
}: {
	table: CardTableBundle;
	controls: CardTableControls;
	events: readonly CardEvent[];
	turn: number;
	/** A round is being played, so someone has the turn. */
	live: boolean;
	mine: boolean;
	hint: string | null;
	children?: ReactNode;
}) {
	const cards = useMessages().games.cards;
	const words = useCardWords();
	const you = table.you;
	const turnText = !live
		? null
		: mine
			? cards.table.yourTurn
			: fmt(cards.table.theirTurn, { name: seatName(cards, table, turn) });
	const eventText = latestEventText(events, words, table);
	// Where focus goes when a status action disappears: the first line that says something.
	const home = turnText ? "turn" : hint ? "hint" : "news";
	const homeRef = useRef<HTMLParagraphElement | null>(null);
	// Whether focus last went to that line. If the status changes under it (the
	// hint goes once someone has the turn), focus follows to the new line.
	const holding = useRef(false);
	useEffect(() => {
		const onFocusIn = (event: FocusEvent) => {
			holding.current = event.target === homeRef.current;
		};
		// Clicking the page leaves the line without focusing anything else.
		const onFocusOut = (event: FocusEvent) => {
			const from = event.target;
			if (from !== homeRef.current || !(from instanceof Element)) {
				return;
			}
			window.setTimeout(() => {
				if (from.isConnected && document.activeElement === document.body) {
					holding.current = false;
				}
			});
		};
		document.addEventListener("focusin", onFocusIn);
		document.addEventListener("focusout", onFocusOut);
		return () => {
			document.removeEventListener("focusin", onFocusIn);
			document.removeEventListener("focusout", onFocusOut);
		};
	}, []);
	useLayoutEffect(() => {
		const line = homeRef.current;
		if (holding.current && line && document.activeElement !== line) {
			line.focus();
		}
	});
	const homeIf = (on: boolean) =>
		on ? { ref: homeRef, tabIndex: -1, ...FOCUS_HOME } : {};
	const latestSeq = events.at(-1)?.seq ?? null;
	// Everything since the last news, so a move's side effects are all said.
	const heardSeq = useRef(latestSeq);
	useEffect(() => {
		heardSeq.current = latestSeq;
	}, [latestSeq]);
	return (
		<>
			<p className="status-line" data-mine={mine} {...homeIf(home === "turn")}>
				{turnText}
			</p>
			{hint ? (
				<p className="status-hint" {...homeIf(home === "hint")}>
					{hint}
				</p>
			) : null}
			{/* The latest thing that happened; the announcer reads it out. */}
			<p className="ticker" {...homeIf(home === "news")}>
				{eventText}
			</p>
			<TableAnnouncer
				news={cardNewsSince(events, heardSeq.current, words, table)}
				turn={turnText}
			/>
			<div className="table-actions">
				{onAutopilot(table) ? null : children}
				{you !== null && onAutopilot(table) ? (
					<AutopilotBack controls={controls} seat={you} />
				) : null}
			</div>
		</>
	);
}

/**
 * The shared table: felt, header, opponents, and the family's middle and hand.
 * A spectator holds no hand, so `hand` shows only for a seated player.
 */
export function TableFrame({
	game,
	rootRef,
	table,
	name,
	seats,
	center,
	status,
	hand,
	flightLayer,
	topExtra,
	overlays,
	tip,
	error,
}: {
	game: CardGame;
	rootRef: RefObject<HTMLDivElement | null>;
	table: CardTableBundle;
	name: string;
	seats: ReactNode;
	center: ReactNode;
	status: ReactNode;
	hand: ReactNode;
	flightLayer: ReactNode;
	topExtra?: ReactNode;
	overlays?: ReactNode;
	/** A first-game tip, between the table and the hand so it never covers either. */
	tip?: ReactNode;
	error: string;
}) {
	const cards = useMessages().games.cards;
	const [rulesOpen, setRulesOpen] = useState(false);
	const strength = useBotStrengthLabel(
		(CARD_BOT_STRENGTH_GAMES as readonly string[]).includes(game.id),
		table,
	);
	return (
		<FullscreenGameShell title={name}>
			<div ref={rootRef} className="cards-felt" data-felt={game.felt}>
				<CardSprite />
				<div className="table-grid" data-extra-controls={Boolean(topExtra)}>
					<header className="table-top">
						<CardCrumbs
							items={[
								{ label: cards.hub.kicker, to: "/cards" },
								{
									label: name,
									to: "/cards/$gameId",
									params: { gameId: game.id },
								},
								{ label: cards.table.crumb },
							]}
						/>
						<div className="table-top-actions">
							{strength ? (
								<span className="text-xs text-[var(--ivory-muted)]">
									{strength}
								</span>
							) : null}
							{topExtra}
							<button
								type="button"
								className="icon-chip"
								aria-label={cards.table.rules}
								onClick={() => setRulesOpen(true)}
							>
								<ScrollText className="h-4 w-4" aria-hidden="true" />
								<span>{cards.table.rules}</span>
							</button>
						</div>
					</header>
					{seats}
					<main className="table-center">
						<span className="felt-name" aria-hidden="true">
							{name}
						</span>
						{center}
					</main>
					<div className="table-status">
						{status}
						{tip}
					</div>
					{table.you === null ? <div className="h-4" /> : hand}
				</div>
				{table.you === null ? (
					<p className="seat-spectating">
						{cards.table.spectating}
						{table.session.joinCode ? (
							<a href={buildInviteUrl("", { code: table.session.joinCode })}>
								{cards.table.rejoin}
							</a>
						) : null}
					</p>
				) : null}
				{error ? <Toast className="error-toast">{error}</Toast> : null}
				{flightLayer}
				{overlays}
				<RulesSheet
					game={game}
					options={table.options}
					seats={table.seats.length}
					open={rulesOpen}
					onClose={() => setRulesOpen(false)}
				/>
			</div>
		</FullscreenGameShell>
	);
}
