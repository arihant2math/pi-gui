// Structured-clone messages over a stream socket, which is what `fork()`'s channel gave the kernel before it ran on a
// pty: each message is a 4-byte length, then the bytes of `v8.serialize`.

import type { Socket } from "node:net";
import { deserialize, serialize } from "node:v8";

/** Calls `receive` with each message that arrives on `socket`, and answers the function that sends one. */
export function frames<In, Out>(socket: Socket, receive: (message: In) => void): (message: Out) => void {
	let pending: Buffer = Buffer.alloc(0);
	socket.on("data", (chunk: Buffer) => {
		pending = pending.length === 0 ? chunk : Buffer.concat([pending, chunk]);
		while (pending.length >= 4) {
			const end = 4 + pending.readUInt32BE(0);
			if (pending.length < end) break;
			const body = pending.subarray(4, end);
			pending = pending.subarray(end);
			receive(deserialize(body));
		}
	});
	return (message) => {
		const body = serialize(message);
		const head = Buffer.allocUnsafe(4);
		head.writeUInt32BE(body.length);
		socket.write(head);
		socket.write(body);
	};
}
