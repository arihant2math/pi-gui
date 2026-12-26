// The token gate: nothing is answered without the token's cookie, over HTTP or the WebSocket.

import assert from "node:assert/strict";
import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { connect } from "node:net";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { WebSocket } from "ws";
import { type Harness, start } from "./harness.ts";

let server: Harness;
before(async () => {
	server = await start();
});
after(() => server.close());

/** How the server answers a WebSocket upgrade that offers `token`: "open", or the status it refused with. */
function upgrade(headers: Record<string, string>, token = server.token): Promise<string> {
	return new Promise((resolve) => {
		const socket = new WebSocket(`${server.origin.replace("http", "ws")}/ws`, token ? [token] : [], { headers });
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

	// The launch address answers a page that keeps the token for the socket and goes on; the cookie doesn't hold it.
	const signIn = await fetch(server.url);
	assert.equal(await signIn.text(), '<!doctype html><script src="/launch.js"></script>');
	assert.match(signIn.headers.get("set-cookie") ?? "", /HttpOnly; SameSite=Strict/);
	assert.ok(!server.cookie.includes(server.token));
	const launch = await fetch(`${server.origin}/launch.js`, { headers: { Cookie: server.cookie } });
	assert.match(await launch.text(), /localStorage\.setItem\("pi-gui\.token"/);

	const page = await fetch(`${server.origin}/`, { headers: { Cookie: server.cookie } });
	assert.equal(page.status, 200);
	assert.equal(page.headers.get("cache-control"), "no-store");
	// A reload of one of the page's own routes answers the page; anything else that is not a file does not.
	const route = await fetch(`${server.origin}/s/some-session`, { headers: { Cookie: server.cookie } });
	assert.match(await route.text(), /<title>pi-gui/);
	const below = await fetch(`${server.origin}/s/assets/some.wasm`, { headers: { Cookie: server.cookie } });
	assert.equal(below.status, 404);
	// Sent as written: `fetch` would fold the dots away before the server saw them.
	const { port } = new URL(server.origin);
	for (const path of ["/../../etc/passwd", "/%2e%2e/%2e%2e/etc/passwd", "/..%2f..%2fetc%2fpasswd"]) {
		const status = await new Promise((resolve) => {
			const headers = { Cookie: server.cookie };
			request({ port, host: "127.0.0.1", path, headers }, (response) => resolve(response.statusCode)).end();
		});
		assert.equal(status, 404, path);
	}
});

test("the WebSocket is refused without the cookie, with the cookie alone, and from another site's page", async () => {
	assert.equal(await upgrade({}), "401");
	// Every server on this machine is sent the cookie, whatever its port: it opens no socket by itself.
	assert.equal(await upgrade({ Cookie: server.cookie }, ""), "401");
	assert.equal(await upgrade({ Cookie: server.cookie }, server.cookie.split("=")[1]), "401");
	assert.equal(await upgrade({ Cookie: server.cookie, Origin: "http://elsewhere.example" }), "401");
	assert.equal(await upgrade({ Cookie: server.cookie, Origin: server.origin }), "open");
});

test("an address that cannot be read and an answer nobody waits for end that request, not the server", async () => {
	const port = Number(new URL(server.origin).port);
	const big = join(server.agentDir, "..", "web", "big.woff2");
	writeFileSync(big, Buffer.alloc(8 << 20));
	/** Send one raw request and leave after `wait` ms, or once the server has closed the connection. */
	const raw = (target: string, wait?: number) =>
		new Promise<string>((resolve) => {
			let answer = "";
			const socket = connect(port, "127.0.0.1", () => {
				socket.write(`GET ${target} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nCookie: ${server.cookie}\r\n\r\n`);
				if (wait !== undefined) setTimeout(() => socket.resetAndDestroy(), wait);
			});
			socket.on("data", (data) => {
				answer += data.toString("latin1").slice(0, 100);
				if (wait === undefined) socket.destroy();
			});
			socket.on("error", () => {}).on("close", () => resolve(answer));
		});
	assert.match(await raw("http://["), /^HTTP\/1.1 400/);
	assert.equal((await fetch(`${server.origin}//`, { headers: { Cookie: server.cookie } })).status, 400);
	// The page left before the file was opened, and while it was sent.
	for (let wait = 0; wait < 20; wait++) await raw("/big.woff2", wait % 4);
	await new Promise((resolve) => setTimeout(resolve, 100));
	assert.equal((await fetch(`${server.origin}/`, { headers: { Cookie: server.cookie } })).status, 200);
});

test("a client that leaves while its socket is refused does not end the server", async () => {
	const port = Number(new URL(server.origin).port);
	const upgrade = `GET /ws HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`;
	for (let wait = 0; wait < 30; wait++) {
		await new Promise<void>((resolve) => {
			const socket = connect(port, "127.0.0.1", () => {
				socket.write(upgrade);
				setTimeout(() => socket.resetAndDestroy(), wait % 3);
			});
			socket.on("error", () => {}).on("close", () => resolve());
		});
	}
	// The server hears of a reset a moment after the client made it; an error nobody takes there fails this run.
	await new Promise((resolve) => setTimeout(resolve, 100));
	assert.equal((await fetch(`${server.origin}/`, { headers: { Cookie: server.cookie } })).status, 200);
});

test("a page of another name that resolves here is answered nothing, and no other page may frame this one", async () => {
	const { port } = new URL(server.origin);
	const named = (host: string) =>
		new Promise<number | undefined>((resolve) => {
			const headers = { Host: host, Cookie: server.cookie };
			request({ port, host: "127.0.0.1", path: "/", headers }, (response) => resolve(response.statusCode)).end();
		});
	assert.equal(await named(`rebound.example:${port}`), 421);
	assert.equal(await named(`localhost:${port}`), 200);
	assert.equal(await upgrade({ Cookie: server.cookie, Host: `rebound.example:${port}` }), "401");

	const page = await fetch(`${server.origin}/`, { headers: { Cookie: server.cookie } });
	assert.equal(page.headers.get("x-frame-options"), "SAMEORIGIN");
	assert.equal(page.headers.get("cross-origin-resource-policy"), "same-origin");
});

test("only a document is opened: never a program, a folder, or a link to one under a document's name", async () => {
	const page = await server.connect();
	const script = join(server.workDir, "run.command");
	writeFileSync(script, "#!/bin/sh\n");
	chmodSync(script, 0o755);
	mkdirSync(join(server.workDir, "Some.app"));
	symlinkSync(script, join(server.workDir, "notes.json"));
	for (const name of ["run.command", "Some.app", "notes.json"]) {
		await assert.rejects(page.call("fs.open", { path: join(server.workDir, name) }), /Only \.json and \.html files/);
	}
	await assert.rejects(page.call("fs.open", { path: "https://example.com/x.html" }), /doesn't exist/);
	page.close();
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
