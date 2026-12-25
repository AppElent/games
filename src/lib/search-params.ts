/**
 * The router's query-string handling. Every value stays the string in the
 * URL: the default parser turns `?code=234567` into a number (and `3E2345`
 * into Infinity), which drops a join or friend code made of digits. Each
 * route's `validateSearch` reads strings.
 */
import { stringifySearchWith } from "@tanstack/react-router";

export function parseSearch(searchStr: string): Record<string, string> {
	return Object.fromEntries(new URLSearchParams(searchStr));
}

/** Strings as they are, so `parseSearch` reads back what was written. */
export const stringifySearch = stringifySearchWith(JSON.stringify);
