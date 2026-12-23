// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useWakeLock } from "../tv/use-wake-lock";

function installWakeLock(
	request: () => Promise<{ release: () => Promise<void> }>,
) {
	Object.defineProperty(navigator, "wakeLock", {
		configurable: true,
		value: { request: vi.fn(request) },
	});
	return (
		navigator as unknown as { wakeLock: { request: ReturnType<typeof vi.fn> } }
	).wakeLock.request;
}

function setVisibility(state: "visible" | "hidden") {
	Object.defineProperty(document, "visibilityState", {
		configurable: true,
		get: () => state,
	});
	document.dispatchEvent(new Event("visibilitychange"));
}

describe("useWakeLock (APP-1234)", () => {
	afterEach(() => {
		cleanup();
		Reflect.deleteProperty(navigator, "wakeLock");
	});

	it("asks on mount and again when the tab is visible again, and releases on unmount", async () => {
		const release = vi.fn(() => Promise.resolve());
		const request = installWakeLock(() => Promise.resolve({ release }));
		const hook = renderHook(() => useWakeLock());
		await act(async () => {});
		expect(request).toHaveBeenCalledTimes(1);
		expect(request).toHaveBeenCalledWith("screen");

		await act(async () => setVisibility("hidden"));
		expect(request).toHaveBeenCalledTimes(1);
		await act(async () => setVisibility("visible"));
		expect(request).toHaveBeenCalledTimes(2);
		expect(hook.result.current).toBe(false);

		hook.unmount();
		expect(release).toHaveBeenCalled();
	});

	it("reports a refused or missing lock without throwing", async () => {
		installWakeLock(() => Promise.reject(new Error("NotAllowedError")));
		const refused = renderHook(() => useWakeLock());
		await act(async () => {});
		expect(refused.result.current).toBe(true);
		refused.unmount();

		Reflect.deleteProperty(navigator, "wakeLock");
		const missing = renderHook(() => useWakeLock());
		expect(missing.result.current).toBe(true);
	});
});
