// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// Clerk Core 3: methods resolve to `{ error }` and update the resource in place.
const signIn = {
	id: undefined as string | undefined,
	status: null as string | null,
	secondFactorVerification: { strategy: null as string | null },
	password: vi.fn(),
	finalize: vi.fn(),
	reset: vi.fn(),
	emailCode: { sendCode: vi.fn(), verifyCode: vi.fn() },
	supportedSecondFactors: [] as { strategy: string }[],
	mfa: { verifyTOTP: vi.fn(), sendEmailCode: vi.fn() },
};
const auth = { isLoaded: true };
const errors: { fields: object; global: null; raw: null } = {
	fields: {},
	global: null,
	raw: null,
};
vi.mock("@clerk/react", () => ({
	useSignIn: () => ({ signIn, errors }),
	useAuth: () => auth,
}));

import { type Locale, LocaleProvider } from "#/lib/i18n";
import { AuthConfigProvider } from "../AuthConfigProvider";
import { SignInForm } from "../SignInForm";

const ok = { error: null };
const clerkError = (code: string) => ({ error: { errors: [{ code }] } });

function renderForm(
	onSuccess = vi.fn(),
	locale: Locale = "en",
	redirect?: string,
) {
	return render(
		<LocaleProvider initialLocale={locale}>
			<AuthConfigProvider>
				<SignInForm onSuccess={onSuccess} redirect={redirect} />
			</AuthConfigProvider>
		</LocaleProvider>,
	);
}

function typeEmail(value = "a@b.com") {
	fireEvent.change(screen.getByLabelText("Email"), { target: { value } });
}

async function openCodeStep() {
	signIn.emailCode.sendCode.mockResolvedValue(ok);
	typeEmail();
	fireEvent.click(
		screen.getByRole("button", { name: "Email me a sign-in code" }),
	);
	return screen.findByLabelText("Code");
}

describe("SignInForm", () => {
	afterEach(() => {
		cleanup();
		signIn.status = null;
		signIn.id = undefined;
		signIn.secondFactorVerification.strategy = null;
		sessionStorage.clear();
		auth.isLoaded = true;
		window.history.replaceState(null, "", "/");
		errors.fields = {};
		signIn.supportedSecondFactors = [];
		for (const fn of [
			signIn.password,
			signIn.finalize,
			signIn.reset,
			signIn.emailCode.sendCode,
			signIn.emailCode.verifyCode,
			signIn.mfa.verifyTOTP,
		]) {
			fn.mockReset();
		}
	});

	it("submits credentials and activates the session", async () => {
		signIn.password.mockImplementation(async () => {
			signIn.status = "complete";
			return ok;
		});
		signIn.finalize.mockResolvedValue(ok);
		const onSuccess = vi.fn();
		renderForm(onSuccess);
		typeEmail();
		fireEvent.change(screen.getByLabelText("Password"), {
			target: { value: "pw" },
		});
		fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
		await vi.waitFor(() => expect(signIn.finalize).toHaveBeenCalled());
		expect(signIn.password).toHaveBeenCalledWith({
			identifier: "a@b.com",
			password: "pw",
		});
		expect(onSuccess).toHaveBeenCalled();
		expect(signIn.emailCode.sendCode).not.toHaveBeenCalled();
	});

	it("marks the credential fields for password managers", () => {
		renderForm();
		expect(screen.getByLabelText("Email").getAttribute("autocomplete")).toBe(
			"username",
		);
		expect(screen.getByLabelText("Password").getAttribute("autocomplete")).toBe(
			"current-password",
		);
	});

	it("shows catalog copy for a password failure, not Clerk's text", async () => {
		signIn.password.mockResolvedValue({
			error: {
				errors: [
					{ code: "form_password_incorrect", longMessage: "Clerk says no." },
				],
			},
		});
		renderForm();
		fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"That password is not right.",
		);
		expect(screen.queryByText("Clerk says no.")).toBeNull();
		expect(signIn.finalize).not.toHaveBeenCalled();
	});

	it("says a reload is needed when an earlier submit already signed in", async () => {
		signIn.password.mockResolvedValue(clerkError("session_exists"));
		renderForm();
		fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"You are already signed in. Reload the page or restart the app.",
		);
	});

	it("points a code-only account to the emailed code", async () => {
		// The real shape: Clerk's wrapper code on top, the API code inside.
		signIn.password.mockResolvedValue({
			error: {
				code: "api_response_error",
				errors: [{ code: "strategy_for_user_invalid" }],
			},
		});
		renderForm();
		fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			'This account has no password. Use "Email me a sign-in code" instead.',
		);
	});

	it("says so when the password sign-in needs a step it does not offer", async () => {
		signIn.password.mockImplementation(async () => {
			signIn.status = "needs_new_password";
			return ok;
		});
		renderForm(vi.fn(), "nl");
		fireEvent.click(screen.getByRole("button", { name: "Inloggen" }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			'Dit account heeft eerst een nieuw wachtwoord nodig. Stel er een in via "Wachtwoord vergeten?".',
		);
		expect(signIn.finalize).not.toHaveBeenCalled();
	});

	describe("second factor", () => {
		const firstFactor = (status: string) => async () => {
			signIn.status = status;
			signIn.supportedSecondFactors = [{ strategy: "totp" }];
			return ok;
		};

		async function enterTotp() {
			signIn.mfa.verifyTOTP.mockImplementation(async () => {
				signIn.status = "complete";
				return ok;
			});
			signIn.finalize.mockResolvedValue(ok);
			await screen.findByText(
				"Enter the 6-digit code from your authenticator app.",
			);
			fireEvent.change(screen.getByLabelText("Code"), {
				target: { value: "123456" },
			});
			fireEvent.click(screen.getByRole("button", { name: "Verify" }));
		}

		it.each(["needs_second_factor", "needs_client_trust"])(
			"follows a password that ends in %s",
			async (status) => {
				signIn.password.mockImplementation(firstFactor(status));
				const onSuccess = vi.fn();
				renderForm(onSuccess);
				fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
				await enterTotp();
				await vi.waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
				expect(signIn.mfa.verifyTOTP).toHaveBeenCalledWith({ code: "123456" });
				expect(signIn.finalize).toHaveBeenCalledTimes(1);
			},
		);

		it("follows an emailed code", async () => {
			signIn.emailCode.verifyCode.mockImplementation(
				firstFactor("needs_second_factor"),
			);
			const onSuccess = vi.fn();
			renderForm(onSuccess);
			fireEvent.change(await openCodeStep(), { target: { value: "424242" } });
			fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
			await enterTotp();
			await vi.waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
			expect(signIn.finalize).toHaveBeenCalledTimes(1);
		});

		it("goes back to a clean sign-in", async () => {
			signIn.password.mockImplementation(firstFactor("needs_second_factor"));
			signIn.reset.mockResolvedValue(ok);
			renderForm();
			typeEmail();
			fireEvent.change(screen.getByLabelText("Password"), {
				target: { value: "pw" },
			});
			fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
			fireEvent.click(
				await screen.findByRole("button", { name: "Back to sign in" }),
			);
			const email = await screen.findByLabelText("Email");
			expect(signIn.reset).toHaveBeenCalled();
			expect((email as HTMLInputElement).value).toBe("a@b.com");
			expect(
				(screen.getByLabelText("Password") as HTMLInputElement).value,
			).toBe("");
			await vi.waitFor(() => expect(document.activeElement).toBe(email));
		});
	});

	describe("email code", () => {
		it("asks for the email before sending a code", async () => {
			renderForm();
			fireEvent.click(
				screen.getByRole("button", { name: "Email me a sign-in code" }),
			);
			expect((await screen.findByRole("alert")).textContent).toBe(
				"Enter your email first.",
			);
			expect(signIn.emailCode.sendCode).not.toHaveBeenCalled();
		});

		it("sends a code, focuses the code field and signs in with it", async () => {
			signIn.emailCode.verifyCode.mockImplementation(async () => {
				signIn.status = "complete";
				return ok;
			});
			signIn.finalize.mockResolvedValue(ok);
			const onSuccess = vi.fn();
			renderForm(onSuccess);
			const field = await openCodeStep();
			expect(signIn.emailCode.sendCode).toHaveBeenCalledWith({
				emailAddress: "a@b.com",
			});
			expect(
				screen.getByText("We sent a 6-digit code to a@b.com."),
			).toBeDefined();
			// The step's focus effect is passive: it can run after the field is found.
			await vi.waitFor(() => expect(document.activeElement).toBe(field));
			expect(field.getAttribute("autocomplete")).toBe("one-time-code");
			expect(field.getAttribute("inputmode")).toBe("numeric");
			const describedBy = field.getAttribute("aria-describedby") ?? "";
			expect(document.getElementById(describedBy)?.textContent).toBe(
				"We sent a 6-digit code to a@b.com.",
			);

			const submit = screen.getByRole("button", { name: "Sign in" });
			expect(submit.hasAttribute("disabled")).toBe(true);
			// A pasted code with separators, longer than six characters.
			fireEvent.change(field, { target: { value: "123-456-7" } });
			expect((field as HTMLInputElement).value).toBe("123456");
			fireEvent.click(submit);
			await vi.waitFor(() => expect(onSuccess).toHaveBeenCalled());
			expect(signIn.emailCode.verifyCode).toHaveBeenCalledWith({
				code: "123456",
			});
			expect(signIn.finalize).toHaveBeenCalled();
		});

		it("shows catalog copy for an unknown email, not Clerk's text", async () => {
			signIn.emailCode.sendCode.mockResolvedValue(
				clerkError("form_identifier_not_found"),
			);
			renderForm();
			typeEmail("nobody@b.com");
			fireEvent.click(
				screen.getByRole("button", { name: "Email me a sign-in code" }),
			);
			expect((await screen.findByRole("alert")).textContent).toBe(
				"No account found with that email.",
			);
			expect(screen.queryByLabelText("Code")).toBeNull();
		});

		it.each([
			["form_code_incorrect", "That code is not right.", "true"],
			[
				"verification_expired",
				"That code has expired. Send a new one.",
				"true",
			],
			// Not the code's fault, so the field stays valid (APP-891).
			["too_many_requests", "Too many attempts. Try again in a moment.", null],
			[
				"network_error",
				"Network error. Check your connection and try again.",
				null,
			],
		])("maps %s on verify", async (code, copy, invalid) => {
			signIn.emailCode.verifyCode.mockResolvedValue(clerkError(code));
			const onSuccess = vi.fn();
			renderForm(onSuccess);
			const field = await openCodeStep();
			fireEvent.change(field, { target: { value: "000000" } });
			fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
			const alert = await screen.findByRole("alert");
			expect(alert.textContent).toBe(copy);
			expect(field.getAttribute("aria-invalid")).toBe(invalid);
			expect(field.getAttribute("aria-describedby")).toContain(alert.id);
			expect(signIn.finalize).not.toHaveBeenCalled();
			expect(onSuccess).not.toHaveBeenCalled();
			await vi.waitFor(() => expect(document.activeElement).toBe(field));
		});

		it("stops on a step it does not offer instead of finalizing", async () => {
			signIn.emailCode.verifyCode.mockImplementation(async () => {
				// Any status but `needs_new_password` gets no reset advice (APP-891).
				signIn.status = "needs_protect_check";
				return ok;
			});
			const onSuccess = vi.fn();
			renderForm(onSuccess);
			const field = await openCodeStep();
			fireEvent.change(field, { target: { value: "424242" } });
			fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
			expect((await screen.findByRole("alert")).textContent).toBe(
				"Signing in to this account needs another step this page doesn't support yet.",
			);
			expect(signIn.finalize).not.toHaveBeenCalled();
			expect(onSuccess).not.toHaveBeenCalled();
		});

		it("returns focus to the email field when sending fails", async () => {
			signIn.emailCode.sendCode.mockResolvedValue(
				clerkError("too_many_requests"),
			);
			renderForm();
			typeEmail();
			fireEvent.click(
				screen.getByRole("button", { name: "Email me a sign-in code" }),
			);
			expect((await screen.findByRole("alert")).textContent).toBe(
				"Too many attempts. Try again in a moment.",
			);
			await vi.waitFor(() =>
				expect(document.activeElement).toBe(screen.getByLabelText("Email")),
			);
		});

		it("reads Clerk's field error before the returned wrapper", async () => {
			signIn.emailCode.verifyCode.mockImplementation(async () => {
				errors.fields = { code: { code: "verification_expired" } };
				return clerkError("something_new");
			});
			renderForm();
			const field = await openCodeStep();
			fireEvent.change(field, { target: { value: "000000" } });
			fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
			expect((await screen.findByRole("alert")).textContent).toBe(
				"That code has expired. Send a new one.",
			);
		});

		it("resends a code and says so", async () => {
			renderForm();
			await openCodeStep();
			fireEvent.click(screen.getByRole("button", { name: "Send a new code" }));
			expect((await screen.findByRole("status")).textContent).toBe(
				"A new code is on its way.",
			);
			expect(signIn.emailCode.sendCode).toHaveBeenLastCalledWith();
		});

		it("returns to the email step and drops the attempt", async () => {
			signIn.reset.mockResolvedValue(ok);
			renderForm();
			await openCodeStep();
			fireEvent.click(
				screen.getByRole("button", { name: "Use a different email" }),
			);
			const email = await screen.findByLabelText("Email");
			expect(signIn.reset).toHaveBeenCalled();
			expect((email as HTMLInputElement).value).toBe("a@b.com");
			// The step's focus effect is passive: it can run after the field is found.
			await vi.waitFor(() => expect(document.activeElement).toBe(email));
		});

		it("shows catalog copy when finalize throws after a good code", async () => {
			signIn.emailCode.verifyCode.mockImplementation(async () => {
				signIn.status = "complete";
				return ok;
			});
			signIn.finalize.mockRejectedValue(new Error("network down"));
			const onSuccess = vi.fn();
			renderForm(onSuccess);
			const field = await openCodeStep();
			fireEvent.change(field, { target: { value: "123456" } });
			fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
			expect((await screen.findByRole("alert")).textContent).toBe(
				"Something went wrong. Please try again.",
			);
			expect(onSuccess).not.toHaveBeenCalled();
			// Not stuck busy: the code can be sent again.
			expect(
				screen
					.getByRole("button", { name: "Send a new code" })
					.hasAttribute("disabled"),
			).toBe(false);
		});

		it("verifies once on a double click", async () => {
			let finish: (value: typeof ok) => void = () => {};
			signIn.emailCode.verifyCode.mockImplementation(
				() =>
					new Promise((resolve) => {
						finish = resolve;
					}),
			);
			renderForm();
			const field = await openCodeStep();
			fireEvent.change(field, { target: { value: "123456" } });
			const submit = screen.getByRole("button", { name: "Sign in" });
			fireEvent.click(submit);
			fireEvent.click(submit);
			fireEvent.submit(field.closest("form") as HTMLFormElement);
			expect(signIn.emailCode.verifyCode).toHaveBeenCalledTimes(1);
			signIn.status = "complete";
			signIn.finalize.mockResolvedValue(ok);
			finish(ok);
			await vi.waitFor(() => expect(signIn.finalize).toHaveBeenCalledTimes(1));
		});

		it("still returns to the email step when dropping the attempt fails", async () => {
			signIn.reset.mockRejectedValue(new Error("offline"));
			renderForm();
			await openCodeStep();
			fireEvent.click(
				screen.getByRole("button", { name: "Use a different email" }),
			);
			expect(await screen.findByLabelText("Email")).toBeDefined();
			expect(signIn.reset).toHaveBeenCalled();
			expect(screen.queryByRole("alert")).toBeNull();
		});

		it("speaks Dutch", async () => {
			signIn.emailCode.verifyCode.mockResolvedValue(
				clerkError("form_code_incorrect"),
			);
			renderForm(vi.fn(), "nl");
			signIn.emailCode.sendCode.mockResolvedValue(ok);
			fireEvent.change(screen.getByLabelText("E-mail"), {
				target: { value: "a@b.com" },
			});
			fireEvent.click(
				screen.getByRole("button", { name: "Mail me een inlogcode" }),
			);
			const field = await screen.findByLabelText("Code");
			fireEvent.change(field, { target: { value: "000000" } });
			fireEvent.click(screen.getByRole("button", { name: "Inloggen" }));
			expect((await screen.findByRole("alert")).textContent).toBe(
				"Die code klopt niet.",
			);
		});
	});

	describe("a reload during the second step (APP-833)", () => {
		function openStep() {
			window.history.replaceState(null, "", "/sign-in?redirect=%2Faccount");
			sessionStorage.setItem("arcade-second-factor", "/sign-in sia_1");
			signIn.id = "sia_1";
			signIn.status = "needs_second_factor";
			signIn.supportedSecondFactors = [
				{ strategy: "totp" },
				{ strategy: "email_code" },
			];
		}

		it("reopens on the method it was on, sending nothing, once Clerk loads", async () => {
			openStep();
			signIn.secondFactorVerification.strategy = "email_code";
			auth.isLoaded = false;
			const form = () => (
				<LocaleProvider initialLocale="en">
					<AuthConfigProvider>
						<SignInForm onSuccess={vi.fn()} />
					</AuthConfigProvider>
				</LocaleProvider>
			);
			const { rerender } = render(form());
			expect(screen.getByRole("status").textContent).toBe("Please wait…");
			expect(screen.queryByLabelText("Password")).toBeNull();
			auth.isLoaded = true;
			rerender(form());
			expect(
				await screen.findByText("We sent a 6-digit code to your email."),
			).toBeDefined();
			// That code may be old by now (APP-891).
			expect(screen.getByRole("status").textContent).toBe(
				"If the code we sent has expired, send a new one.",
			);
			expect(signIn.mfa.sendEmailCode).not.toHaveBeenCalled();
		});

		it("sends the first code of a fresh attempt, whatever Clerk recorded (APP-891)", async () => {
			signIn.password.mockImplementation(async () => {
				signIn.id = "sia_1";
				signIn.status = "needs_second_factor";
				signIn.supportedSecondFactors = [{ strategy: "email_code" }];
				signIn.secondFactorVerification.strategy = "email_code";
				return ok;
			});
			signIn.mfa.sendEmailCode.mockResolvedValue(ok);
			renderForm();
			fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
			await vi.waitFor(() =>
				expect(signIn.mfa.sendEmailCode).toHaveBeenCalledTimes(1),
			);
			expect(
				screen.queryByText("If the code we sent has expired, send a new one."),
			).toBeNull();
		});

		it("remembers the step while it is open, and forgets it on the way back", async () => {
			window.history.replaceState(null, "", "/sign-in");
			signIn.password.mockImplementation(async () => {
				signIn.id = "sia_1";
				signIn.status = "needs_second_factor";
				signIn.supportedSecondFactors = [{ strategy: "totp" }];
				return ok;
			});
			signIn.reset.mockResolvedValue(ok);
			renderForm();
			fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
			const back = await screen.findByRole("button", {
				name: "Back to sign in",
			});
			// The mark is written and removed in a passive effect, which can land
			// after the button renders, so wait for it rather than read it once.
			await vi.waitFor(() =>
				expect(sessionStorage.getItem("arcade-second-factor")).toBe(
					"/sign-in sia_1",
				),
			);
			fireEvent.click(back);
			await screen.findByLabelText("Password");
			await vi.waitFor(() =>
				expect(sessionStorage.getItem("arcade-second-factor")).toBeNull(),
			);
		});

		it.each([
			["another attempt", () => (signIn.id = "sia_2")],
			["a finished attempt", () => (signIn.status = "complete")],
			["no memory of the step", () => sessionStorage.clear()],
			[
				"another page's step",
				() => window.history.replaceState(null, "", "/forgot-password"),
			],
		])("shows the form for %s", (_, change) => {
			openStep();
			change();
			renderForm();
			expect(screen.getByLabelText("Password")).toBeDefined();
			expect(sessionStorage.getItem("arcade-second-factor")).toBeNull();
		});
	});

	describe("a late Clerk answer (APP-833)", () => {
		function pending() {
			let answer: (value: unknown) => void = () => {};
			signIn.password.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						answer = resolve;
					}),
			);
			return (status: string, result: unknown = ok) => {
				signIn.status = status;
				signIn.supportedSecondFactors = [{ strategy: "totp" }];
				answer(result);
				return new Promise((resolve) => setTimeout(resolve));
			};
		}
		const submit = () =>
			fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));

		it("does not sign in or navigate after a newer submit", async () => {
			const answer = pending();
			const onSuccess = vi.fn();
			renderForm(onSuccess);
			submit();
			cleanup();
			renderForm(onSuccess);
			pending();
			submit();
			await answer("complete");
			expect(signIn.finalize).not.toHaveBeenCalled();
			expect(onSuccess).not.toHaveBeenCalled();
			expect(screen.getByLabelText("Password")).toBeDefined();
		});

		it("signs in without navigating when the player only left", async () => {
			const answer = pending();
			signIn.finalize.mockResolvedValue(ok);
			const onSuccess = vi.fn();
			renderForm(onSuccess);
			submit();
			cleanup();
			await answer("complete");
			expect(signIn.finalize).toHaveBeenCalledTimes(1);
			expect(onSuccess).not.toHaveBeenCalled();
		});

		it("signs in without navigating when the form was only reopened", async () => {
			const answer = pending();
			signIn.finalize.mockResolvedValue(ok);
			const onSuccess = vi.fn();
			renderForm(onSuccess);
			submit();
			cleanup();
			renderForm(onSuccess);
			await answer("complete");
			expect(signIn.finalize).toHaveBeenCalledTimes(1);
			expect(onSuccess).not.toHaveBeenCalled();
		});

		it("does not check a code against another attempt; resending starts over", async () => {
			signIn.id = "sia_b";
			renderForm();
			fireEvent.change(await openCodeStep(), { target: { value: "424242" } });
			signIn.id = "sia_a";
			// A stale error of an earlier try must not hide the reason.
			errors.fields = { code: { code: "form_code_incorrect" } };
			fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
			expect((await screen.findByRole("alert")).textContent).toBe(
				"That code has expired. Send a new one.",
			);
			expect(signIn.emailCode.verifyCode).not.toHaveBeenCalled();
			fireEvent.click(screen.getByRole("button", { name: "Send a new code" }));
			await vi.waitFor(() =>
				expect(signIn.emailCode.sendCode).toHaveBeenLastCalledWith({
					emailAddress: "a@b.com",
				}),
			);
			expect(signIn.emailCode.sendCode).toHaveBeenCalledTimes(2);
		});

		it("records no attempt for a resend that failed after a takeover (APP-891)", async () => {
			signIn.id = "sia_b";
			renderForm();
			await openCodeStep();
			signIn.id = "sia_a";
			signIn.emailCode.sendCode.mockResolvedValue(clerkError("network_error"));
			const resend = screen.getByRole("button", { name: "Send a new code" });
			fireEvent.click(resend);
			await screen.findByRole("alert");
			signIn.emailCode.sendCode.mockResolvedValue(ok);
			fireEvent.click(resend);
			await vi.waitFor(() =>
				expect(signIn.emailCode.sendCode).toHaveBeenCalledTimes(3),
			);
			// Not `sendCode()` on sia_a, which would mail that attempt's address.
			expect(signIn.emailCode.sendCode).toHaveBeenLastCalledWith({
				emailAddress: "a@b.com",
			});
		});

		it("ignores an emailed code's answer after a newer submit", async () => {
			let answer: (value: typeof ok) => void = () => {};
			signIn.emailCode.verifyCode.mockImplementation(
				() =>
					new Promise((resolve) => {
						answer = resolve;
					}),
			);
			const onSuccess = vi.fn();
			renderForm(onSuccess);
			fireEvent.change(await openCodeStep(), { target: { value: "424242" } });
			fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
			cleanup();
			renderForm(onSuccess);
			pending();
			submit();
			signIn.status = "complete";
			answer(ok);
			await new Promise((resolve) => setTimeout(resolve));
			expect(signIn.finalize).not.toHaveBeenCalled();
			expect(onSuccess).not.toHaveBeenCalled();
		});
	});

	const locked = {
		error: {
			errors: [
				{ code: "user_locked", meta: { lockout_expires_in_seconds: 600 } },
			],
		},
	};

	it("shows how long a locked account waits, for a password and a code", async () => {
		signIn.password.mockResolvedValue(locked);
		renderForm();
		fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Try again in 10 minutes.",
		);
		cleanup();
		signIn.emailCode.sendCode.mockResolvedValue(locked);
		renderForm();
		typeEmail();
		fireEvent.click(
			screen.getByRole("button", { name: "Email me a sign-in code" }),
		);
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Try again in 10 minutes.",
		);
	});

	it("keeps the return page on the sign-up and reset links (APP-596)", () => {
		renderForm(vi.fn(), "en", "/cards/toepen");
		expect(
			screen
				.getByRole("link", { name: "Create an account" })
				.getAttribute("href"),
		).toBe("/sign-up?redirect=%2Fcards%2Ftoepen");
		expect(
			screen
				.getByRole("link", { name: "Forgot password?" })
				.getAttribute("href"),
		).toBe("/forgot-password?redirect=%2Fcards%2Ftoepen");
	});

	it("leaves an unsafe return page off the links", () => {
		renderForm(vi.fn(), "en", "//evil.example");
		expect(
			screen
				.getByRole("link", { name: "Create an account" })
				.getAttribute("href"),
		).toBe("/sign-up");
	});
});
