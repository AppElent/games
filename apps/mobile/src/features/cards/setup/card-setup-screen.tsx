/**
 * One game's front door: who to play, how many opponents, which house rules.
 * Playing the computer needs no account; hosting friends does.
 */
import {
	type BotStrength,
	DEFAULT_BOT_STRENGTH,
	withBotStrength,
} from "@arcadeclub/core/bot-strength";
import {
	CARD_BOT_STRENGTH_GAMES,
	type CardGameDefinition,
	type CardGameId,
	getCardGame,
	isCardGameId,
} from "@arcadeclub/core/cards/engine";
import {
	houseRuleSwitches,
	matchLength,
	specialCardSwitch,
	specialCards,
} from "@arcadeclub/core/cards/table-view";
import { gameErrorMessage } from "@arcadeclub/core/errors";
import { initialHouseRules, setHouseRule } from "@arcadeclub/core/table-engine";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { haptics } from "../../../feedback/haptics";
import { playerCount, plural, useI18n } from "../../../i18n";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { ChoiceList } from "../../../ui/choice-list";
import { Notice } from "../../../ui/notice";
import { SwitchRow } from "../../../ui/switch-row";
import { AppText } from "../../../ui/text";
import { onlineSessionHref } from "../../play/app-games";
import { GameScreen } from "../../play/game-header";
import { OnlineScreenFrame } from "../../sessions/components/online-screen-frame";
import { HostGate } from "../../sessions/host/host-gate";
import { useHostSession } from "../../sessions/host/use-host-session";
import {
	HouseRuleSwitches,
	OpponentStepper,
	SetupSection,
	StrengthField,
} from "../../table/setup-fields";
import { speakQueued } from "../../table/use-table-announcer";
import { PlayingCard } from "../deck/playing-card";
import { RulesSheet } from "../deck/rules-sheet";
import { useCardWords } from "../deck/use-card-words";

export function CardSetupScreen({ gameId }: { gameId: string }) {
	const router = useRouter();
	const { t } = useI18n();
	const cards = t.games.cards;
	if (!isCardGameId(gameId)) {
		return (
			<OnlineScreenFrame
				title={t.catalog["card-games"].title}
				blocked={cards.session.updateToPlay}
				blockedMessage={cards.session.updateToPlayHint}
				blockedAction={{
					label: cards.session.backToGames,
					onPress: () => router.replace("/cards"),
				}}
			/>
		);
	}
	return <Setup game={getCardGame(gameId)} gameId={gameId} />;
}

function Setup({
	game,
	gameId,
}: {
	game: CardGameDefinition;
	gameId: CardGameId;
}) {
	const router = useRouter();
	const { t, locale } = useI18n();
	const cards = t.games.cards;
	const text = cards.games[gameId];
	const hosting = useHostSession("card-games");
	const [mode, setMode] = useState<"computer" | "friends">("computer");
	const [opponents, setOpponents] = useState(Math.min(game.players.max - 1, 3));
	const [options, setOptions] = useState(() => initialHouseRules(game.options));
	const [rulesOpen, setRulesOpen] = useState(false);
	const openRules = useCallback(() => setRulesOpen(true), []);
	const [strength, setStrength] = useState<BotStrength>(DEFAULT_BOT_STRENGTH);
	const words = useCardWords();
	const solo = mode === "computer";
	// Against the computer the table size is known; friends are still to come.
	const seats = solo ? opponents + 1 : null;
	const houseRules = houseRuleSwitches(words, game, seats);
	const special = useMemo(() => specialCards(words, game), [words, game]);
	const length = matchLength(words, game, options, seats);
	useSpokenChange(length);
	const toggle = (id: string, on: boolean) =>
		setOptions((current) => setHouseRule(game.options, current, id, on));

	// Only a game whose levels play apart offers the choice.
	const picksStrength =
		solo && opponents > 0 && CARD_BOT_STRENGTH_GAMES.includes(gameId);

	const create = async () => {
		const session = await hosting.host({
			joinMode: solo ? "solo" : "room",
			title: text.name,
			gameId,
			options: picksStrength ? withBotStrength(options, strength) : options,
			bots: solo ? opponents : 0,
			start: solo,
		});
		if (!session) return;
		haptics.moveMade();
		router.replace(onlineSessionHref("card-games", session.sessionId));
	};

	return (
		<>
			<GameScreen
				onRules={openRules}
				id="card-games"
				title={text.name}
				detail={text.blurb}
				players={playerCount(t.common.playerCount, game.players)}
			>
				<SetupSection label={cards.setup.modeLabel}>
					<ChoiceList
						choices={[
							{
								value: "computer",
								label: cards.setup.vsComputer,
								detail: cards.setup.vsComputerHint,
							},
							{
								value: "friends",
								label: cards.setup.withFriends,
								detail: cards.setup.withFriendsHint,
							},
						]}
						value={mode}
						onChange={setMode}
						accessibilityLabel={cards.setup.modeLabel}
						testID="cards-mode"
					/>
				</SetupSection>
				{solo ? (
					<SetupSection label={cards.setup.opponentsLabel}>
						<OpponentStepper
							value={opponents}
							min={game.players.min - 1}
							max={game.players.max - 1}
							label={plural(locale, opponents, cards.setup.opponents)}
							fewer={cards.setup.fewerOpponents}
							more={cards.setup.moreOpponents}
							onChange={setOpponents}
							testPrefix="cards"
						/>
					</SetupSection>
				) : null}
				{picksStrength ? (
					<StrengthField
						value={strength}
						onChange={setStrength}
						words={t.common.botStrength}
						testPrefix="cards"
					/>
				) : null}
				{special.length > 0 ? (
					<SetupSection label={cards.setup.specialCards}>
						<AppText variant="caption">{cards.setup.specialCardsHint}</AppText>
						<Card>
							{special.map((card) => {
								const { on, disabled } = specialCardSwitch(
									card,
									options,
									seats,
								);
								const option = card.option;
								return (
									<SwitchRow
										key={card.key}
										label={card.name}
										hint={card.effect}
										value={on}
										disabled={disabled}
										onChange={(next) => {
											if (option !== null) {
												toggle(option, card.adds ? next : !next);
											}
										}}
										leading={<PlayingCard card={card.sample} width={36} />}
										testID={`cards-power-${card.key}`}
									/>
								);
							})}
						</Card>
					</SetupSection>
				) : null}
				<HouseRuleSwitches
					heading={cards.setup.houseRules}
					rules={houseRules}
					chosen={options}
					onChange={toggle}
					testPrefix="cards"
				/>
				{length ? (
					<AppText
						variant="caption"
						accessibilityLiveRegion="polite"
						testID="cards-match-length"
					>
						{length}
					</AppText>
				) : null}
				<Notice
					message={
						hosting.error
							? gameErrorMessage(t, hosting.error, cards.setup.couldNotCreate)
							: null
					}
				/>
				{!solo && !hosting.isSignedIn ? (
					<HostGate />
				) : (
					<Button
						label={solo ? cards.setup.playNow : cards.setup.openRoom}
						onPress={create}
						busy={hosting.busy}
						disabled={!solo && !hosting.canHost}
						testID="cards-create"
					/>
				)}
				<Button
					variant="plain"
					label={cards.setup.rulesButton}
					onPress={() => setRulesOpen(true)}
					testID="cards-rules"
				/>
			</GameScreen>
			<RulesSheet
				game={game}
				options={options}
				seats={seats}
				open={rulesOpen}
				onClose={() => setRulesOpen(false)}
			/>
		</>
	);
}

/**
 * Reads out a line when it changes, not when the screen opens. Android hears
 * it through the live region; iOS has none, so VoiceOver is told directly.
 */
function useSpokenChange(text: string | null) {
	const shown = useRef(text);
	useEffect(() => {
		if (text === shown.current) return;
		shown.current = text;
		if (text !== null && Platform.OS === "ios") speakQueued(text);
	}, [text]);
}
