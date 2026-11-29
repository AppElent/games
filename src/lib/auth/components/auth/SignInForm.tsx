import {
	authErrorMessage,
	codeFieldInvalid,
	unsupportedStepKey,
} from "@arcadeclub/core/auth-errors";
import { needsSecondFactor } from "@arcadeclub/core/second-factor";
import { useSignIn } from "@clerk/react";
import { useEffect, useId, useRef, useState } from "react";
import { authPageHref } from "#/lib/auth/core";
import { fmt, useI18n } from "#/lib/i18n";
import { AuthButton } from "./AuthButton";
import { useAuthConfig } from "./AuthConfigProvider";
import { AuthError } from "./AuthError";
import { AuthField } from "./AuthField";
import { orThrow } from "./clerkResult";
import { SecondFactorStep } from "./SecondFactorStep";
import { useResumeSecondFactor } from "./secondFactorResume";
import { TestLoginButton } from "./TestLoginButton";
import { useAuthErrorText } from "./useAuthErrorText";
import { EMAIL_CODE_LENGTH, useEmailCodeSignIn } from "./useEmailCodeSignIn";
import { useSignInAttempt } from "./useSignInAttempt";

/**
 * Email and password, or an emailed code for accounts that have no password
 * (made on the phone with a code). The code step replaces the password step
 * on the same screen; "Use a different email" drops the attempt and returns.
 * An account with two-step verification gets `SecondFactorStep` after either,
 * and a reload during that step reopens it.
 */
export function SignInForm({
	onSuccess,
	redirect,
}: {
	onSuccess: () => void;
	/** The page to return to, kept on the links to sign-up and reset. */
	redirect?: string;
}) {
	const { signIn } = useSignIn();
	const config = useAuthConfig();
	const { messages, locale } = useI18n();
	const copy = messages.auth;
	const errorText = useAuthErrorText();
	const emailCode = useEmailCodeSignIn();
	const begin = useSignInAttempt();
	const [step, setStep] = useState<"password" | "code" | "secondFactor">(
		"password",
	);
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [code, setCode] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const emailRef = useRef<HTMLInputElement>(null);
	const codeRef = useRef<HTMLInputElement>(null);
	const stepShown = useRef(step);
	const codeBodyId = useId();
	const codeErrorId = useId();
	const [resumed, setResumed] = useState(false);
	const resuming = useResumeSecondFactor(() => {
		setResumed(true);
		setStep("secondFactor");
	});

	// Focus follows the step, but not on first render.
	useEffect(() => {
		if (stepShown.current === step) return;
		stepShown.current = step;
		// The second step focuses its own field.
		(step === "code" ? codeRef : emailRef).current?.focus();
	}, [step]);

	const codeError = authErrorMessage(messages, locale, emailCode.error);
	const busy = loading || emailCode.busy !== null;

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		const attempt = begin();
		setError(null);
		emailCode.clearError();
		setLoading(true);
		try {
			await orThrow(signIn.password({ identifier: email, password }));
			if (!attempt.isLatest()) return;
			if (signIn.status === "complete") {
				await orThrow(signIn.finalize());
				if (attempt.isShown()) onSuccess();
			} else if (needsSecondFactor(signIn.status)) {
				setStep("secondFactor");
			} else {
				setError(copy.errors[unsupportedStepKey(signIn.status)]);
			}
		} catch (err) {
			if (attempt.isLatest()) setError(errorText(err));
		} finally {
			setLoading(false);
		}
	}

	async function sendCode() {
		setError(null);
		if (!email.trim()) {
			emailCode.clearError();
			setError(copy.signIn.emailFirst);
			emailRef.current?.focus();
			return;
		}
		if (await emailCode.send(email)) {
			setCode("");
			setNotice(null);
			setStep("code");
		} else {
			emailRef.current?.focus();
		}
	}

	async function verifyCode(e: React.FormEvent) {
		e.preventDefault();
		setNotice(null);
		const result = await emailCode.verify(code);
		if (result === "signedIn") {
			onSuccess();
		} else if (result === "secondFactor") {
			setStep("secondFactor");
		} else {
			codeRef.current?.focus();
		}
	}

	async function resendCode() {
		setNotice(null);
		if (await emailCode.resend(email)) {
			setNotice(copy.signInCode.resent);
		}
		codeRef.current?.focus();
	}

	async function changeEmail() {
		await emailCode.startOver();
		setCode("");
		setNotice(null);
		setStep("password");
	}

	if (resuming) {
		return (
			<p role="status" className="text-center text-sm text-[var(--auth-muted)]">
				{copy.signIn.busy}
			</p>
		);
	}

	if (step === "secondFactor") {
		return (
			<SecondFactorStep
				resumed={resumed}
				onSuccess={onSuccess}
				onBack={() => {
					setResumed(false);
					setPassword("");
					setCode("");
					setStep("password");
				}}
			/>
		);
	}

	if (step === "code") {
		return (
			<form onSubmit={verifyCode} noValidate className="flex flex-col gap-3">
				<div className="text-sm text-[var(--auth-fg)]">
					<p className="font-medium">{copy.signInCode.title}</p>
					<p id={codeBodyId} className="mt-1 text-[var(--auth-muted)]">
						{fmt(copy.signInCode.body, { email: email.trim() })}
					</p>
				</div>
				<AuthError id={codeErrorId} message={codeError} />
				<p
					role="status"
					className="text-sm text-[var(--auth-muted)] empty:hidden"
				>
					{notice}
				</p>
				<AuthField
					label={copy.signInCode.code}
					type="text"
					inputMode="numeric"
					autoComplete="one-time-code"
					inputRef={codeRef}
					describedBy={codeError ? `${codeBodyId} ${codeErrorId}` : codeBodyId}
					invalid={codeFieldInvalid(emailCode.error)}
					value={code}
					onChange={(value) =>
						setCode(value.replace(/\D/g, "").slice(0, EMAIL_CODE_LENGTH))
					}
					required
				/>
				<AuthButton
					loading={emailCode.busy === "verify"}
					busyLabel={copy.signIn.busy}
					disabled={busy || code.length !== EMAIL_CODE_LENGTH}
				>
					{copy.signInCode.submit}
				</AuthButton>
				<AuthButton
					type="button"
					variant="secondary"
					loading={emailCode.busy === "resend"}
					busyLabel={copy.signIn.busy}
					disabled={busy}
					onClick={resendCode}
				>
					{copy.signInCode.resend}
				</AuthButton>
				<button
					type="button"
					disabled={busy}
					onClick={changeEmail}
					className="self-center px-3 py-2 text-xs text-[var(--auth-muted)] hover:underline disabled:opacity-60"
				>
					{copy.signInCode.differentEmail}
				</button>
			</form>
		);
	}

	return (
		<form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
			<AuthError message={error ?? codeError} />
			<AuthField
				label={copy.signIn.email}
				type="email"
				autoComplete="username"
				inputRef={emailRef}
				value={email}
				onChange={setEmail}
				required
			/>
			<AuthField
				label={copy.signIn.password}
				type="password"
				autoComplete="current-password"
				value={password}
				onChange={setPassword}
				required
			/>
			<AuthButton
				loading={loading}
				busyLabel={copy.signIn.busy}
				disabled={busy}
			>
				{copy.signIn.submit}
			</AuthButton>
			<AuthButton
				type="button"
				variant="secondary"
				loading={emailCode.busy === "send"}
				busyLabel={copy.signIn.busy}
				disabled={busy}
				onClick={sendCode}
			>
				{copy.signIn.emailCode}
			</AuthButton>
			<TestLoginButton
				onSuccess={onSuccess}
				onSecondFactor={() => setStep("secondFactor")}
				disabled={busy}
			/>
			<div className="mt-1 flex justify-between text-xs text-[var(--auth-muted)]">
				{config.features.forgotPassword ? (
					<a
						href={authPageHref(config.paths.forgotPassword, redirect)}
						className="hover:underline"
					>
						{copy.signIn.forgotPassword}
					</a>
				) : (
					<span />
				)}
				<a
					href={authPageHref(config.paths.signUp, redirect)}
					className="hover:underline"
				>
					{copy.signIn.createAccount}
				</a>
			</div>
		</form>
	);
}
