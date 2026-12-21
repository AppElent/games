/**
 * The release notes from appelent.nl (APP-1957), loaded at most once per page
 * load and shared by the notice and /whats-new. A failed load is forgotten,
 * so opening /whats-new tries again. Nothing waits for it.
 */
import {
	fetchWhatsNewFeed,
	type WhatsNewFeed,
	type WhatsNewReader,
} from "@arcadeclub/core/whats-new";
import { useEffect, useState } from "react";
import { readStored, writeJson } from "#/lib/games/local-store";

/** The web deploys every merge, so it runs the newest release on the web. */
export const WEB_READER: WhatsNewReader = { platform: "web" };

/** localStorage: the release the notice last showed (`seenReleaseKey`). */
export const SEEN_KEY = "arcade:whats-new-seen";

/**
 * Gives up after ten seconds, so a slow network shows nothing. The body is
 * read inside the same window, so a stalled body is cut off too.
 */
async function fetchWithTimeout(url: string) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 10_000);
	try {
		const response = await fetch(url, {
			signal: controller.signal,
			headers: { accept: "application/json" },
		});
		if (!response.ok) return { ok: false, json: async () => null };
		const body: unknown = await response.json();
		return { ok: true, json: async () => body };
	} finally {
		clearTimeout(timer);
	}
}

let pending: Promise<WhatsNewFeed | null> | null = null;

export function loadWhatsNew(): Promise<WhatsNewFeed | null> {
	if (!pending) {
		pending = fetchWhatsNewFeed(fetchWithTimeout).then((feed) => {
			if (!feed) pending = null;
			return feed;
		});
	}
	return pending;
}

/** Test seam: forget the loaded feed. */
export function resetWhatsNewForTests() {
	pending = null;
}

export type WhatsNewState =
	| { status: "loading" }
	| { status: "failed" }
	| { status: "ready"; feed: WhatsNewFeed };

export function useWhatsNew(): WhatsNewState {
	const [state, setState] = useState<WhatsNewState>({ status: "loading" });
	useEffect(() => {
		let live = true;
		void loadWhatsNew().then((feed) => {
			if (live)
				setState(feed ? { status: "ready", feed } : { status: "failed" });
		});
		return () => {
			live = false;
		};
	}, []);
	return state;
}

/** The stored marker, or null where nothing readable is stored. */
export function readSeen(): string | null {
	return readStored(
		SEEN_KEY,
		(raw) => {
			const value: unknown = JSON.parse(raw);
			return typeof value === "string" ? value : null;
		},
		null,
	);
}

/** Whether the marker was saved: false where storage is missing or blocked. */
export function writeSeen(value: string): boolean {
	return writeJson(SEEN_KEY, value);
}
