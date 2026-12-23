// The token gate: nothing is answered without the token's cookie, over HTTP or the WebSocket.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { WebSocket } from "ws";
import { type Harness, start } from "./harness.ts";

let server: Harness;
before(async () => {
	server = await start();
});
after(() => server.close());

/** How the server answers a WebSocket upgrade: "open", or the status it refused with. */
function upgrade(headers: Record<string, string>): Promise<string> {
	return new Promise((resolve) => {
		const socket = new WebSocket(`${server.origin.replace("http", "ws")}/ws`, { headers });
		socket.once("open", () => {
			socket.close();
			resolve("open");
		});
		socket.once("unexpected-response", (_request, response) => resolve(String(response.statusCode)));
		socket.once("error", () => {});
	});
}

test("HTTP answers 401 without the cookie, and the launch address trades the token for it", async () => {
	assert.equal((await fetch(`${server.origin}/`)).status, 401);
	assert.equal((await fetch(`${server.origin}/?token=wrong`)).status, 401);

	const signIn = await fetch(server.url, { redirect: "manual" });
	assert.equal(signIn.status, 302);
	assert.equal(signIn.headers.get("location"), "/");
	assert.match(signIn.headers.get("set-cookie") ?? "", /HttpOnly; SameSite=Strict/);

	const page = await fetch(`${server.origin}/`, { headers: { Cookie: server.cookie } });
	assert.equal(page.status, 200);
	assert.equal(page.headers.get("cache-control"), "no-store");
	// A reload of one of the page's own routes answers the page; anything else that is not a file does not.
	const route = await fetch(`${server.origin}/s/some-session`, { headers: { Cookie: server.cookie } });
	assert.match(await route.text(), /<title>pi-gui/);
	assert.equal((await fetch(`${server.origin}/../../etc/passwd`, { headers: { Cookie: server.cookie } })).status, 404);
});

test("the WebSocket is refused without the cookie and from another site's page", async () => {
	assert.equal(await upgrade({}), "401");
	assert.equal(await upgrade({ Cookie: server.cookie, Origin: "http://elsewhere.example" }), "401");
	assert.equal(await upgrade({ Cookie: server.cookie, Origin: server.origin }), "open");
});

test("a request the server cannot read is answered in words", async () => {
	const page = await server.connect();
	await assert.rejects(page.call("sessions.nope" as "sessions.list", null), /no method "sessions.nope"/);
	await assert.rejects(
		page.call("sessions.open", { session: 7 as unknown as string }),
		/^Error: Couldn't open the session\./,
	);
	page.close();
});
