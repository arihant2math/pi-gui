// Tells the server how much of the terminals' output the page took: a program that writes faster than the page takes
// it waits (the server's `ptys.ts`), so that what else comes over the one connection never queues behind its output.

import type { Server } from "../transport/server.ts";

/** Output is told of in steps of this many characters: well under what the server sends ahead. */
const STEP = 32 * 1024;

/**
 * Counts every terminal's output as it arrives, shown or not: the server goes on sending that of a terminal whose
 * pane is gone, and a page in the background draws nothing but takes it all the same.
 */
export function tellTakenOutput(server: Server): void {
	let taken = 0;
	server.on("pty.data", ({ data }) => {
		taken += data.length;
		if (taken < STEP) return;
		// A connection that dropped owes nothing: the server counts anew for the next one.
		server.call("pty.taken", { chars: taken }).catch(() => {});
		taken = 0;
	});
}
