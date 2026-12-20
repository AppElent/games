import type { play as en } from "../en/play";

export const play = {
	subtitle: "Kies een spel.",
	continue: "Verder spelen",
	onlineGame: "Online spel",
	savedGame: "Opgeslagen spel",
	inLobby: "In de wachtkamer",
	inProgress: "Bezig",
	withPlayers: "Met {names}",
	code: "Code {code}",
	remove: "Verwijderen",
	removeOnlineTitle: "Uit Verder spelen halen?",
	removeOnlineBody:
		"Het spel zelf gaat door. Je kunt opnieuw meedoen met de code.",
	removeSavedTitle: "Dit opgeslagen spel verwijderen?",
	removeSavedBody: "Je voortgang in dit spel gaat verloren.",
	removePuzzleTitle: "Deze puzzel verwijderen?",
	removePuzzleBody: "Hij verdwijnt uit je puzzellijst in deze browser.",
	removeGame: "{game} verwijderen",
	removeGameDetail: "{game} verwijderen, {detail}",
	againstComputer: "Tegen de computer",
	passAndPlay: "Samen op dit apparaat",
	cancelLobbyTitle: "Dit spel annuleren?",
	cancelLobbyBody:
		"Niemand kan nog meedoen en het verdwijnt bij iedereen uit Verder spelen.",
	cancelLobby: "Spel annuleren",
	keepLobby: "Laten staan",
	updateReady:
		"Er staat een nieuwe versie klaar. Herstart om hem te gebruiken.",
	restart: "Herstarten",
	taglines: {
		sudoku: "Klassiek, Killer en Binair. Werkt offline.",
		backgammon: "Samen op deze telefoon, of daag een vriend uit.",
		hitster: "Zet nummers op je tijdlijn. Host een feestkamer.",
		"beat-the-clock": "Omschrijf vijf woorden tegen de klok, in teams.",
		"card-games":
			"Pesten, Klaverjassen, Jokeren, Hartenjagen, Boerenbridge en meer, tegen de computer of vrienden.",
		"dice-games":
			"Yatzy, 10.000, Mexen en Blufpoker, alleen, tegen de computer of met vrienden.",
	},
} satisfies typeof en;
