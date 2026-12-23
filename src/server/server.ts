// The server: one HTTP listener on this machine only, the page's WebSocket, and the parts behind them.

import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { getAgentDir, ModelRuntime, SettingsManager } from "@earendil-works/pi-coding-agent";
import { WebSocketServer } from "ws";
import { readBlob } from "../host/snapshot.ts";
import type { Events } from "../protocol/methods.ts";
import type { ServerMessage } from "../protocol/wire.ts";
import { answer } from "./dispatch.ts";
import { handlers } from "./handlers.ts";
import type { Host } from "./host.ts";
import { Hosts } from "./hosts.ts";
import { hasCookie, isOwnHost, type Site, serve } from "./http.ts";
import { Logins } from "./logins.ts";
import { defaultAfterSignIn } from "./models.ts";
import { type Page, pageOf, push } from "./page.ts";
import { Ptys } from "./ptys.ts";
import { SessionIndex } from "./session-index.ts";
import { SettledMarks } from "./settled-marks.ts";
import { Trust } from "./trust.ts";

/** How to start the server. */
export interface ServerOptions {
	/** The port to listen on; when it is taken, the next free one. Zero takes any free port. */
	port: number;
	/** The folder of the built page. */
	webDir: string;
	/** The program a session's host runs. */
	hostEntry: string;
	/** The folder the server was started in from a terminal, which a new session is proposed in. */
	launchFolder?: string;
}

/** A started server. */
export interface RunningServer {
	/** The address to open, token included. */
	url: string;
	/** Stop the hosts and terminals, then the server. */
	close(): Promise<void>;
}

/** pi's session directory: its environment variable, then its setting, then the agent directory's own. */
function sessionsRoot(agentDir: string): string {
	const fromEnv = process.env.PI_CODING_AGENT_SESSION_DIR?.replace(/^~(?=$|\/)/, homedir());
	const settings = SettingsManager.create(homedir(), agentDir, { projectTrusted: false });
	return fromEnv || settings.getSessionDir() || join(agentDir, "sessions");
}

async function listen(server: Server, port: number): Promise<number> {
	for (let candidate = port; ; candidate++) {
		try {
			await new Promise<void>((resolve, reject) => {
				server.once("error", reject);
				server.listen(candidate, "127.0.0.1", () => {
					server.off("error", reject);
					resolve();
				});
			});
			return (server.address() as AddressInfo).port;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
		}
	}
}

/** Start the server on pi's agent directory. */
export async function startServer({ port, webDir, hostEntry, launchFolder }: ServerOptions): Promise<RunningServer> {
	const agentDir = getAgentDir();
	// What hosts and terminals start with: the person's own environment, taken before the line below changes it.
	const env = { ...process.env };
	const runtime = await ModelRuntime.create({
		authPath: join(agentDir, "auth.json"),
		modelsPath: join(agentDir, "models.json"),
	});
	// pi installs the packages named in settings while it loads resources, unless it is offline. pi-gui never
	// installs them. The model catalog above already took its own view of the network and is not affected.
	process.env.PI_OFFLINE = "1";

	const pages = new Set<Page>();
	const broadcast = (message: ServerMessage) => {
		for (const page of pages) page.send(message);
	};
	const marks = new SettledMarks(join(agentDir, "pi-gui", "settled.json"));
	const index = new SessionIndex(sessionsRoot(agentDir), marks, (upserts, removed) =>
		broadcast(push("sessions.changed", { upserts, removed })),
	);
	// pi's shared state changed, here or in the host `from`: every page and every other host hears of it.
	const changed = (what: Events["global.changed"]["what"], from?: Host) => {
		broadcast(push("global.changed", { what }));
		hosts.changed(what, from);
	};
	const hosts = new Hosts(hostEntry, env, index, changed, broadcast);
	const deviceId = () => SettingsManager.create(homedir(), agentDir, { projectTrusted: false }).getOrCreateDeviceId();
	const logins = new Logins(runtime, deviceId, async (provider) => {
		changed("auth");
		// The provider's own catalog may list more once it is signed in; a default model is chosen among them.
		await runtime.refresh({ providers: [provider], signal: AbortSignal.timeout(15_000) }).catch(() => {});
		const model = await defaultAfterSignIn(runtime, agentDir, provider);
		if (model) changed("settings");
		changed("models");
		return model;
	});
	const ptys = new Ptys(env);
	const table = handlers({
		agentDir,
		launchFolder,
		index,
		hosts,
		runtime,
		logins,
		trust: new Trust(agentDir),
		ptys,
		changed,
	});
	// Fresh catalogs once, in the background, as pi itself fetches them after it starts.
	void runtime.refresh().then(() => broadcast(push("global.changed", { what: "models" })));

	const http = createServer();
	const listening = await listen(http, port);
	const origins = [`http://127.0.0.1:${listening}`, `http://localhost:${listening}`];
	const site: Site = {
		webDir,
		origins,
		token: randomBytes(32).toString("base64url"),
		cookie: `pi-gui-${listening}`,
		blob: async (session, blob) => {
			const host = hosts.find(session);
			if (host?.started) return host.ask("session.blob", { session, blob });
			const row = index.get(session);
			if (!row) throw new Error("That session isn't here any more.");
			return readBlob(row.file, blob);
		},
	};
	// Whatever a request is made of, it ends that request and nothing else.
	http.on("request", (request, response) => void serve(site, request, response).catch(() => response.destroy()));

	const sockets = new WebSocketServer({ noServer: true });
	http.on("upgrade", (request, socket, head) => {
		const { origin } = request.headers;
		// A browser names the page that opens a socket; only this server's own page may. Other programs name none.
		const allowed =
			request.url === "/ws" &&
			isOwnHost(request, site) &&
			hasCookie(request, site) &&
			(!origin || origins.includes(origin));
		if (!allowed) {
			// A client that leaves before it read the refusal is no failure of the server's.
			socket.on("error", () => {});
			socket.end("HTTP/1.1 401 Unauthorized\r\n\r\n");
			return;
		}
		sockets.handleUpgrade(request, socket, head, (socket) => {
			const page = pageOf(socket);
			pages.add(page);
			socket.on("message", async (data, binary) => {
				if (binary) return;
				const response = await answer(data.toString(), page, table, (request) => hosts.relay(request));
				if (response) page.send(response);
			});
			// A frame that breaks the protocol is the end of that socket, not of the server.
			socket.on("error", () => socket.terminate());
			socket.on("close", () => {
				pages.delete(page);
				hosts.drop(page);
				logins.drop(page);
				ptys.drop(page);
			});
		});
	});

	return {
		url: `${origins[0]}/?token=${site.token}`,
		close: async () => {
			index.close();
			ptys.closeAll();
			for (const socket of sockets.clients) socket.terminate();
			await hosts.stopAll();
			await runtime.settleCredentialWrites();
			http.close();
			http.closeAllConnections();
		},
	};
}
