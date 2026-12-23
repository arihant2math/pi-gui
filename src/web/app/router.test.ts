// An address read as a place, and a place written as an address.

import assert from "node:assert/strict";
import { test } from "node:test";
import { hrefOf, parsePlace } from "./router.ts";

test("an address names a screen, and the settings section over it", () => {
	assert.deepEqual(parsePlace("/", ""), { route: { screen: "start", folder: undefined }, settings: undefined });
	assert.deepEqual(parsePlace("/", "?folder=%2Fcode%2Fa%20b"), {
		route: { screen: "start", folder: "/code/a b" },
		settings: undefined,
	});
	assert.deepEqual(parsePlace("/s/2026-01-03_ab%2Fc", "?settings=appearance"), {
		route: { screen: "session", session: "2026-01-03_ab/c" },
		settings: "appearance",
	});
	assert.equal(parsePlace("/nowhere", "").route.screen, "missing");
	assert.equal(parsePlace("/s/%E0%A4%A", "").route.screen, "missing");
});

test("a place's address reads back as the place", () => {
	for (const place of [
		{ route: { screen: "start" as const, folder: undefined }, settings: undefined },
		{ route: { screen: "start" as const, folder: "/Users/ann/my code" }, settings: "models" },
		{ route: { screen: "session" as const, session: "a b/c?d" }, settings: "appearance" },
	]) {
		const url = new URL(hrefOf(place.route, place.settings), "http://pi");
		assert.deepEqual(parsePlace(url.pathname, url.search), place);
	}
});
