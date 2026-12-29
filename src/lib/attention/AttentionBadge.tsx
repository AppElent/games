/**
 * Draws nothing. Puts what waits on the signed-in player (`friends.attention`:
 * turns, joins to a room they host, invites, friend requests) on the tab: a
 * count before the title and a dot on the favicon (APP-1238). The web has no
 * push; this is what a player with the tab in the background sees.
 *
 * Route `head()`s write the title on every navigation, so the count is put
 * back whenever the title changes.
 */
import { attentionTotal } from "@arcadeclub/core/push";
import { useConvexAuth, useQuery } from "convex/react";
import { useEffect, useRef } from "react";
import { fmt, useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";

const FAVICON = "/favicon.ico";
const ICON_ID = "attention-icon";
const ICON_SIZE = 64;
/** The count a title starts with, as `webTitle` writes it. */
const COUNTED = /^\(\d+\+?\)\s/;

/** A count as the tab shows it: up to 9, then "9+". */
export function badgeLabel(count: number) {
	return count > 9 ? "9+" : String(count);
}

/** `title` with `count` in front, or bare for none; any earlier count is replaced. */
export function countedTitle(title: string, count: number, format: string) {
	const bare = title.replace(COUNTED, "");
	return count > 0
		? fmt(format, { count: badgeLabel(count), title: bare })
		: bare;
}

export function AttentionBadge() {
	const { isAuthenticated } = useConvexAuth();
	const attention = useQuery(
		api.friends.attention,
		isAuthenticated ? {} : "skip",
	);
	const count = isAuthenticated ? attentionTotal(attention) : 0;
	const format = useMessages().profile.notifications.webTitle;
	const countRef = useRef(count);
	countRef.current = count;

	useEffect(() => {
		const apply = () => applyTitle(countRef.current, format);
		const observer = new MutationObserver(apply);
		observer.observe(document.head, {
			subtree: true,
			childList: true,
			characterData: true,
		});
		return () => observer.disconnect();
	}, [format]);

	useEffect(() => {
		applyTitle(count, format);
		let cancelled = false;
		void faviconWith(count).then((href) => {
			if (!cancelled) setIcon(href);
		});
		return () => {
			cancelled = true;
		};
	}, [count, format]);

	return null;
}

function applyTitle(count: number, format: string) {
	const next = countedTitle(document.title, count, format);
	if (document.title !== next) document.title = next;
}

function setIcon(href: string) {
	let link = document.getElementById(ICON_ID) as HTMLLinkElement | null;
	if (!link) {
		link = document.createElement("link");
		link.id = ICON_ID;
		link.rel = "icon";
		document.head.appendChild(link);
	}
	if (link.href !== href) link.href = href;
}

/** The favicon with a dot holding `count`, or the plain one for none. */
async function faviconWith(count: number): Promise<string> {
	if (count === 0) return FAVICON;
	const canvas = document.createElement("canvas");
	canvas.width = ICON_SIZE;
	canvas.height = ICON_SIZE;
	const context = canvas.getContext("2d");
	if (!context) return FAVICON;
	try {
		const image = new Image();
		image.src = FAVICON;
		await image.decode();
		context.drawImage(image, 0, 0, ICON_SIZE, ICON_SIZE);
	} catch {
		// No icon to draw on: the dot alone still says something waits.
	}
	const radius = ICON_SIZE * 0.3;
	const centre = ICON_SIZE - radius;
	context.beginPath();
	context.arc(centre, radius, radius, 0, Math.PI * 2);
	context.fillStyle = "#ff3d7f";
	context.fill();
	context.fillStyle = "#ffffff";
	context.font = `bold ${Math.round(radius * 1.3)}px sans-serif`;
	context.textAlign = "center";
	context.textBaseline = "middle";
	context.fillText(badgeLabel(count), centre, radius + 1);
	return canvas.toDataURL("image/png");
}
