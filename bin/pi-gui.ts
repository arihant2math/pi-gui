#!/usr/bin/env node
// Starts pi-gui: builds the page, starts the server, prints its address and opens it. Where the Mac app already runs a
// server for the same pi home, it shows that one's address instead.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { enableCompileCache } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildWeb, watchWeb, webDir } from "../scripts/build-web.ts";

// Before the server's code loads, which then need not be compiled anew at each start.
enableCompileCache();
const { startServer } = await import("../src/server/server.ts");

const { values } = parseArgs({
	options: {
		port: { type: "string", default: "4747" },
		"no-open": { type: "boolean", default: false },
		watch: { type: "boolean", default: false },
		"until-stdin-closes": { type: "boolean", default: false },
		another: { type: "boolean", default: false },
	},
});
const port = Number(values.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
	console.error(`--port takes a port number, not "${values.port}".`);
	process.exit(2);
}

const open = (url: string) => {
	if (process.platform === "darwin" && !values["no-open"]) spawn("open", [url], { stdio: "ignore" }).unref();
};

/**
 * The address of the server the Mac app runs, when it answers: the app keeps it in a file (mac/Sources/Server.swift),
 * and a server that still runs takes the token in it.
 */
async function appServer(): Promise<string | undefined> {
	const record = join(homedir(), "Library", "Application Support", "dev.anaren.pi-gui", "server");
	try {
		const url = readFileSync(record, "utf8").trim();
		const answer = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(2000) });
		return answer.ok && answer.headers.has("set-cookie") ? url : undefined;
	} catch {
		return undefined;
	}
}

// Two servers open the same session twice, and both write to its file. A pi home of its own (`PI_CODING_AGENT_DIR`)
// shares no session with the app's server.
const running = values.another || process.env.PI_CODING_AGENT_DIR ? undefined : await appServer();
if (running) {
	console.log(`pi-gui is already running, in the Mac app. Its address:\n${running}`);
	console.log("To start a second server over the same sessions anyway, add --another.");
	open(running);
	process.exit(0);
}

// Built at every start: the server and the hosts run from the source as it is now, and an older page may not fit them.
if (values.watch) await watchWeb();
else await buildWeb();

// Started in a folder, as `pi` is, a new session is proposed there. The home folder says nothing: it is where a
// terminal opens, and where the Mac app starts this.
const launchFolder = process.cwd() === homedir() ? undefined : process.cwd();
const server = await startServer({
	port,
	webDir,
	hostEntry: fileURLToPath(new URL("../src/host/main.ts", import.meta.url)),
	launchFolder,
});
console.log(server.url);
open(server.url);

const stop = () => void server.close().finally(() => process.exit(0));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, stop);
// The Mac app holds the other end of standard input: it closes when the app is gone, however it went.
if (values["until-stdin-closes"]) process.stdin.once("end", stop).resume();
