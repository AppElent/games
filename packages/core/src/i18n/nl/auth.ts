import type { auth as en } from "../en/auth";

export const auth = {
	signIn: {
		title: "Inloggen",
		subtitle: "Host online spellen en houd je naam op al je toestellen.",
		email: "E-mail",
		password: "Wachtwoord",
		submit: "Inloggen",
		busy: "Even geduld…",
		emailCode: "Mail me een inlogcode",
		emailFirst: "Vul eerst je e-mailadres in.",
		forgotPassword: "Wachtwoord vergeten?",
		noAccount: "Nieuw hier?",
		createAccount: "Account aanmaken",
		devNote: "Testaccount ingevuld (ontwikkelomgeving).",
	},
	signInCode: {
		title: "Check je e-mail",
		body: "We hebben een code van 6 cijfers gestuurd naar {email}.",
		code: "Code",
		submit: "Inloggen",
		resend: "Stuur een nieuwe code",
		resent: "Er komt een nieuwe code aan.",
		differentEmail: "Ander e-mailadres gebruiken",
	},
	secondFactor: {
		title: "Bevestig dat jij het bent",
		prompt: {
			totp: "Vul de code van 6 cijfers uit je authenticator-app in.",
			phone_code:
				"We hebben een code van 6 cijfers ge-sms't naar {destination}.",
			email_code:
				"We hebben een code van 6 cijfers gestuurd naar {destination}.",
			backup_code: "Vul een van de back-upcodes in die je hebt bewaard.",
		},
		promptUnsent: {
			phone_code: "We sms'en een code van 6 cijfers naar {destination}.",
			email_code: "We mailen een code van 6 cijfers naar {destination}.",
		},
		sendCode: "Stuur een code",
		resumed: "Is de code die we stuurden verlopen? Vraag dan een nieuwe aan.",
		codeExpired: "Die code is verlopen. Vul een nieuwe in.",
		yourPhone: "je telefoon",
		yourEmail: "je e-mailadres",
		backupCode: "Back-upcode",
		submit: "Bevestigen",
		switchTo: {
			totp: "Authenticator-app gebruiken",
			phone_code: "Sms een code naar {destination}",
			email_code: "Mail een code naar {destination}",
			backup_code: "Back-upcode gebruiken",
		},
		passwordChanged:
			"Je wachtwoord is gewijzigd. Nog één stap om in te loggen.",
		methodLocked:
			"Te veel foute codes voor deze methode. Kies hieronder een andere, of ga terug en log opnieuw in.",
		onlyMethodLocked: "Te veel foute codes. Ga terug en log opnieuw in.",
		attemptEnded:
			"Deze inlogpoging duurde te lang en kan niet verder. Ga terug en log opnieuw in.",
		noMethod:
			"De tweede stap van je account werkt niet in Arcade Club. Een code uit een authenticator-app, sms of e-mail werkt wel, net als een back-upcode. Mail privacy@appelent.nl voor hulp. Je kunt als gast blijven spelen.",
		confirm: {
			methodLocked:
				"Te veel foute codes voor deze methode. Gebruik hieronder een andere, of annuleer en probeer het opnieuw.",
			onlyMethodLocked: "Te veel foute codes. Annuleer en probeer het opnieuw.",
			attemptEnded: "Dit duurde te lang. Annuleer en probeer het opnieuw.",
		},
		backToSignIn: "Terug naar inloggen",
	},
	signUp: {
		title: "Account aanmaken",
		subtitle:
			"Kies een e-mailadres en wachtwoord. Zonder account speel je als gast.",
		firstName: "Voornaam",
		submit: "Account aanmaken",
		haveAccount: "Heb je al een account?",
	},
	verifyEmail: {
		title: "Bevestig je e-mail",
		body: "Vul de code van 6 cijfers in die we naar {email} stuurden.",
		submit: "Bevestigen",
	},
	reset: {
		title: "Wachtwoord herstellen",
		body: "We mailen je een code om een nieuw wachtwoord te kiezen.",
		sendCode: "Code versturen",
		codeBody:
			"Vul de code in die we naar {email} stuurden en kies een nieuw wachtwoord.",
		newPassword: "Nieuw wachtwoord",
		submit: "Wachtwoord instellen",
	},
	errors: {
		generic: "Er ging iets mis. Probeer het opnieuw.",
		identifierNotFound: "Geen account gevonden met dat e-mailadres.",
		passwordIncorrect: "Dat wachtwoord klopt niet.",
		noPassword:
			'Dit account heeft geen wachtwoord. Gebruik "Mail me een inlogcode".',
		identifierExists: "Er bestaat al een account met dat e-mailadres.",
		emailInvalid: "Vul een geldig e-mailadres in.",
		required: "Dit veld is verplicht.",
		passwordTooShort: "Dat wachtwoord is te kort.",
		passwordPwned: "Dat wachtwoord komt voor in een datalek. Kies een ander.",
		passwordDoesNotMeetRequirements: "Dat wachtwoord is niet sterk genoeg.",
		codeIncorrect: "Die code klopt niet.",
		codeExpired: "Die code is verlopen. Vraag een nieuwe aan.",
		codeAttemptsExceeded: "Te veel foute codes. Vraag een nieuwe aan.",
		tooManyRequests: "Te veel pogingen. Probeer het zo opnieuw.",
		accountLocked:
			"Dit account is tijdelijk vergrendeld na te veel mislukte pogingen. Probeer het later opnieuw.",
		network: "Netwerkfout. Controleer je verbinding en probeer opnieuw.",
		tooLong: "Dat is te lang.",
		alreadySignedIn:
			"Je bent al ingelogd. Herlaad de pagina of herstart de app.",
		signInAgain:
			"Log voor je veiligheid eerst opnieuw in en probeer het dan nog eens.",
		unsupportedStep:
			"Inloggen op dit account vraagt een extra stap die deze pagina nog niet ondersteunt.",
		needsNewPassword:
			'Dit account heeft eerst een nieuw wachtwoord nodig. Stel er een in via "Wachtwoord vergeten?".',
	},
	lockout: {
		body: "Dit account is tijdelijk vergrendeld na te veel mislukte pogingen. Probeer het over {duration} opnieuw.",
		seconds: { one: "{count} seconde", other: "{count} seconden" },
		minutes: { one: "{count} minuut", other: "{count} minuten" },
		hours: { one: "{count} uur", other: "{count} uur" },
	},
} satisfies typeof en;
