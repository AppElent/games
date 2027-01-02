// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import type { Id } from "../../../../convex/_generated/dataModel";

const calls = vi.hoisted(() => [] as { name: string; args: unknown }[]);
const auth = vi.hoisted(() => ({
	isSignedIn: false,
	getToken: vi.fn(async () => "test-token"),
}));
vi.mock("@clerk/react", () => ({ useAuth: () => auth }));
vi.mock("convex/react", () => ({
	useConvex: () => ({ mutation: async () => null }),
	useConvexAuth: () => ({ isAuthenticated: false, isLoading: false }),
	useQuery: () => undefined,
	useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
		const name = getFunctionName(ref);
		return (args: unknown) => {
			calls.push({ name, args });
			return Promise.resolve(
				name === "sudoku:saveProgress" ? { saved: true, updatedAt: 2 } : null,
			);
		};
	},
}));

vi.mock("@tanstack/react-router", () => ({ Link: () => null }));

import { SoloPuzzle } from "../SoloPuzzle";
import { KEEP_CLOCK_MS, type PuzzleStateDoc } from "../useSoloPuzzleSession";

const SESSION = "session_1" as Id<"gameSessions">;

function puzzle(status: PuzzleStateDoc["status"], variant = "binary") {
	const binary = variant === "binary";
	const cells = binary ? 36 : 81;
	const state = {
		sessionId: SESSION,
		source: "generated",
		status,
		variant: binary ? "binary" : undefined,
		size: binary ? 6 : undefined,
		givens: "0".repeat(cells),
		digits: "0".repeat(cells),
		cornerNotes: Array(cells).fill(0),
		centerNotes: Array(cells).fill(0),
		colors: Array(cells).fill(0),
		autoCleanup: false,
		elapsedSeconds: 0,
		createdAt: 1,
		updatedAt: 1,
	} as unknown as PuzzleStateDoc;
	return (
		<LocaleProvider initialLocale="en">
			<SoloPuzzle sessionId={SESSION} title="Puzzle" state={state} />
		</LocaleProvider>
	);
}

const kept = () => calls.filter((call) => call.name === "sudoku:keepClock");
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubEnv("VITE_CONVEX_URL", "https://test-123.convex.cloud");
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => Response.json({ status: "success", value: null })),
	);
	auth.isSignedIn = false;
	calls.length = 0;
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	vi.useRealTimers();
});

it("folds the clock on the server each minute while the puzzle runs, without a board change", async () => {
	render(puzzle("active"));
	await wait(KEEP_CLOCK_MS * 6);
	expect(kept()).toHaveLength(6);
	kept().forEach(({ args }, index) => {
		expect(args).toMatchObject({
			sessionId: SESSION,
			elapsedSeconds: (index + 1) * 60,
		});
	});
	expect(calls.some((call) => call.name === "sudoku:saveProgress")).toBe(false);
});

it("stops while paused and starts again on resume", async () => {
	render(puzzle("paused"));
	await wait(KEEP_CLOCK_MS * 3);
	expect(kept()).toHaveLength(0);
	fireEvent.click(screen.getByRole("button", { name: "Resume" }));
	await wait(KEEP_CLOCK_MS);
	expect(kept()).toHaveLength(1);
	expect(kept()[0].args).toMatchObject({ elapsedSeconds: 60 });
});

const pauses = () => calls.filter((call) => call.name === "sudoku:setPaused");

it("sends the signed-in player’s pause with their Convex session", async () => {
	auth.isSignedIn = true;
	render(puzzle("active"));
	await wait(12_000);
	vi.setSystemTime(Date.now() + 5000);
	fireEvent(window, new Event("pagehide"));
	await wait(0);
	expect(auth.getToken).toHaveBeenCalledWith({ template: "convex" });
	const [, request] = vi.mocked(fetch).mock.calls[0];
	expect(request?.headers).toMatchObject({
		Authorization: "Bearer test-token",
	});
	expect(JSON.parse(String(request?.body))).toMatchObject({
		path: "sudoku:setPaused",
		args: [{ sessionId: SESSION, paused: true, elapsedSeconds: 17 }],
	});
});

for (const variant of ["classic", "binary"]) {
	it(`${variant} counts delayed ticks but bounds sleep at two heartbeat periods`, async () => {
		render(puzzle("active", variant));
		// Move wall time without delivering any interval callbacks.
		vi.setSystemTime(Date.now() + 30_000);
		await wait(KEEP_CLOCK_MS);
		expect(kept()[0].args).toMatchObject({ elapsedSeconds: 90 });
		expect(screen.getByText("1:30")).toBeTruthy();
		vi.setSystemTime(Date.now() + 8 * 3600_000);
		await wait(KEEP_CLOCK_MS);
		expect(kept()[1].args).toMatchObject({ elapsedSeconds: 210 });
		await wait(KEEP_CLOCK_MS);
		expect(kept()[2].args).toMatchObject({ elapsedSeconds: 270 });
	});

	it(`${variant} pauses on navigation but stays active across StrictMode and backgrounding`, async () => {
		const board = render(<StrictMode>{puzzle("active", variant)}</StrictMode>);
		fireEvent(document, new Event("visibilitychange"));
		await wait(KEEP_CLOCK_MS);
		expect(kept()).toHaveLength(1);
		expect(pauses()).toHaveLength(0);
		board.unmount();
		await wait(0);
		expect(pauses()).toHaveLength(1);
		expect(pauses()[0].args).toMatchObject({
			sessionId: SESSION,
			paused: true,
		});
	});
	it(`${variant} pauses immediately on pagehide, including a return from browser cache`, async () => {
		const board = render(puzzle("active", variant));
		await wait(12000);
		fireEvent(window, new Event("pagehide"));
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(fetch).toHaveBeenCalledWith(
			"https://test-123.convex.cloud/api/mutation",
			expect.objectContaining({
				keepalive: true,
				body: expect.stringContaining("sudoku:setPaused"),
			}),
		);
		await wait(360000);
		expect(kept()).toHaveLength(0);
		expect(screen.getByRole("button", { name: "Resume" })).toBeTruthy();
		expect(screen.getByText("0:12")).toBeTruthy();
		board.unmount();
		await wait(0);
		expect(pauses()).toHaveLength(0);
	});
	it.each(["paused", "completed"] as const)(
		`${variant} leaves a %s board alone`,
		async (status) => {
			const board = render(puzzle(status, variant));
			fireEvent(window, new Event("pagehide"));
			board.unmount();
			await wait(0);
			expect(pauses()).toHaveLength(0);
			expect(fetch).not.toHaveBeenCalled();
		},
	);
}
