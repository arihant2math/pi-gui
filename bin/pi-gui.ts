#!/usr/bin/env node
// Starts pi-gui: builds the page when it is missing, starts the server, prints its address and opens it.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildWeb, watchWeb, webDir } from "../scripts/build-web.ts";
import { startServer } from "../src/server/server.ts";

const { values } = parseArgs({
	options: {
		port: { type: "string", default: "4747" },
		"no-open": { type: "boolean", default: false },
		watch: { type: "boolean", default: false },
		"until-stdin-closes": { type: "boolean", default: false },
	},
});
const port = Number(values.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
	console.error(`--port takes a port number, not "${values.port}".`);
	process.exit(2);
}

if (values.watch) await watchWeb();
else if (!existsSync(join(webDir, "index.html"))) await buildWeb();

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
if (process.platform === "darwin" && !values["no-open"]) spawn("open", [server.url], { stdio: "ignore" }).unref();

const stop = () => void server.close().finally(() => process.exit(0));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, stop);
// The Mac app holds the other end of standard input: it closes when the app is gone, however it went.
if (values["until-stdin-closes"]) process.stdin.once("end", stop).resume();
