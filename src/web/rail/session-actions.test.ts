// Deleting the session on screen: the page hears nothing of its end, and keeps it when the delete is refused.

import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { memoryRouter, RouterContext } from "../app/router.ts";
import { type Answers, fails, fakeServer } from "../fixtures/fake-server.ts";
import { type OpenSessions, OpenSessionsContext } from "../stores/open-sessions.ts";
import { ServerContext } from "../transport/server.ts";
import { type SessionActions, useSessionActions } from "./session-actions.ts";

/** Deletes `session` on a page that shows "one": what was asked of the server and the store, and where the page is. */
async function remove(session: string, answer: Answers["sessions.delete"], close: () => null = () => null) {
	const did: string[] = [];
	const server = fakeServer({
		"sessions.close": (params) => {
			did.push(`close ${params.session}`);
			return close();
		},
		"sessions.delete": (params) => {
			did.push(`delete ${params.session}`);
			return answer?.(params) ?? null;
		},
	});
	const open = {
		read: (id: string) => (id === "one" ? {} : undefined),
		reopen: (id: string) => did.push(`reopen ${id}`),
	} as unknown as OpenSessions;
	const router = memoryRouter("/s/one");
	let actions: SessionActions | undefined;
	const Row = () => {
		actions = useSessionActions();
		return null;
	};
	const row = createElement(OpenSessionsContext, { value: open }, createElement(Row));
	renderToStaticMarkup(
		createElement(ServerContext, { value: server }, createElement(RouterContext, { value: router }, row)),
	);
	const error = await actions?.remove(session).then(
		() => undefined,
		(error: Error) => error.message,
	);
	return { did, error, screen: router.place().route.screen };
}

test("a deleted session is followed no longer before it ends, and the start screen takes its place", async () => {
	assert.deepEqual(await remove("one", () => null), {
		did: ["close one", "delete one"],
		error: undefined,
		screen: "start",
	});
});

test("a refused delete says why and opens the session on screen again", async () => {
	assert.deepEqual(await remove("one", fails("In use.")), {
		did: ["close one", "delete one", "reopen one"],
		error: "In use.",
		screen: "session",
	});
});

test("a delete that can't reach the server says why and leaves the session on screen alone", async () => {
	assert.deepEqual(await remove("one", () => null, fails("The connection to Pi was lost.")), {
		did: ["close one"],
		error: "The connection to Pi was lost.",
		screen: "session",
	});
});

test("deleting a session that isn't on screen leaves the page where it is", async () => {
	assert.equal((await remove("two", () => null)).screen, "session");
	assert.deepEqual((await remove("two", fails("In use."))).did, ["close two", "delete two"]);
});
