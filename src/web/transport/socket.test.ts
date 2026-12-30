// When a call waits for the socket and when it fails.

import assert from "node:assert/strict";
import { test } from "node:test";
import { CallInterrupted } from "./server.ts";
import { connect } from "./socket.ts";

test("a call before the first connection waits for it; one while the connection is down fails at once", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const sockets: FakeSocket[] = [];
	class FakeSocket {
		static OPEN = 1;
		readyState = 0;
		sent: string[] = [];
		onopen = () => {};
		onclose = () => {};
		constructor() {
			sockets.push(this);
		}
		send(data: string) {
			this.sent.push(data);
		}
	}
	const localStorage = { getItem: () => "the-token" };
	Object.assign(globalThis, { WebSocket: FakeSocket, localStorage, fetch: async () => ({ status: 200 }) });
	const server = connect("ws://pi/ws");
	const [socket] = sockets as [FakeSocket];
	const early = server.call("global.info", null);
	assert.deepEqual(socket.sent, []);
	socket.readyState = FakeSocket.OPEN;
	socket.onopen();
	assert.equal(socket.sent.length, 1);

	socket.readyState = 3;
	socket.onclose();
	await assert.rejects(early, /connection to Pi was lost/);
	await assert.rejects(early, CallInterrupted, "it went out: the server may have run it");
	const prompt = server.call("session.prompt", { session: "s", text: "typed while offline" });
	await assert.rejects(prompt, /connection to Pi was lost/);
	await assert.rejects(prompt, (error) => !(error instanceof CallInterrupted), "it never went out");
	// Nothing waits to go out when the server is back.
	t.mock.timers.tick(500);
	const [, next] = sockets as [FakeSocket, FakeSocket];
	next.readyState = FakeSocket.OPEN;
	next.onopen();
	assert.deepEqual(next.sent, []);

	// Asked to try again it doesn't wait, and the try it was waiting for doesn't come on top.
	server.retry();
	assert.equal(sockets.length, 2, "it is connected");
	next.onclose();
	server.retry();
	server.retry();
	assert.equal(server.state(), "connecting");
	t.mock.timers.tick(10_000);
	assert.equal(sockets.length, 3);
});
