// Structured-clone messages over a stream socket, which is what `fork()`'s channel gave the kernel before it ran on a
// pty: each message is a 4-byte length, then the bytes of `v8.serialize`.

import type { Socket } from "node:net";
import { deserialize, serialize } from "node:v8";

/** Calls `receive` with each message that arrives on `socket`, and answers the function that sends one. */
export function frames<In, Out>(socket: Socket, receive: (message: In) => void): (message: Out) => void {
	let chunks: Buffer[] = [];
	let bytes = 0;
	/** How many bytes the next message takes to read: those of its length, then all of it. */
	let needed = 4;
	socket.on("data", (chunk: Buffer) => {
		chunks.push(chunk);
		bytes += chunk.length;
		// Joined once they are all here: joining at every read would copy a large message as often as it is read from.
		if (bytes < needed) return;
		let pending = Buffer.concat(chunks, bytes);
		for (;;) {
			needed = pending.length < 4 ? 4 : 4 + pending.readUInt32BE(0);
			if (pending.length < needed) break;
			const body = pending.subarray(4, needed);
			pending = pending.subarray(needed);
			receive(deserialize(body));
		}
		chunks = [pending];
		bytes = pending.length;
	});
	return (message) => {
		const body = serialize(message);
		const head = Buffer.allocUnsafe(4);
		head.writeUInt32BE(body.length);
		socket.write(head);
		socket.write(body);
	};
}
