// The server: one HTTP listener on this machine only, the page's WebSocket, and the parts behind them.

import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { getAgentDir, ModelRuntime, SettingsManager } from "@earendil-works/pi-coding-agent";
import { WebSocketServer } from "ws";
import { applyHttpSettings } from "../host/pi-internal.ts";
import { readBlob } from "../host/snapshot.ts";
import { Trust } from "../host/trust.ts";
import type { Events } from "../protocol/methods.ts";
import type { ServerMessage } from "../protocol/wire.ts";
import { Away } from "./away.ts";
import { answer } from "./dispatch.ts";
import { handlers, hostHandlers } from "./handlers.ts";
import type { Host } from "./host.ts";
import { Hosts } from "./hosts.ts";
import { hasCookie, isOwnHost, offersToken, type Site, serve } from "./http.ts";
import { Logins } from "./logins.ts";
import { defaultAfterSignIn } from "./models.ts";
import { type Page, pageOf, push } from "./page.ts";
import { watchKeybindings, watchModels } from "./pi-config.ts";
import { Ptys } from "./ptys.ts";
import { SessionIndex } from "./session-index.ts";
import { migrateSettled } from "./settled-migration.ts";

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
	/** Stop listening, then end the terminals and the hosts. */
	close(): Promise<void>;
}

/** The requests with which the person has a session do something. */
const SPOKEN: ReadonlySet<string> = new Set([
	"session.prompt",
	"session.sendReview",
	"session.sideHandoff",
	"session.bash",
	"session.compact",
	"session.uiRespond",
]);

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
	// What hosts and terminals start with: the person's own environment, taken before the lines below change it.
	const env = { ...process.env };
	const settings = () => SettingsManager.create(homedir(), agentDir, { projectTrusted: false });
	// The server asks for model catalogs and signs in to providers; a host applies the same to its own requests.
	applyHttpSettings(settings());
	const runtime = await ModelRuntime.create({
		authPath: join(agentDir, "auth.json"),
		modelsPath: join(agentDir, "models.json"),
	});
	const pages = new Set<Page>();
	const broadcast = (message: ServerMessage) => {
		for (const page of pages) page.send(message);
	};
	const index = new SessionIndex(sessionsRoot(agentDir), (upserts, removed) => {
		broadcast(push("sessions.changed", { upserts, removed }));
		away.workChanged();
	});
	const away = new Away({
		file: join(agentDir, "pi-gui.json"),
		url: () => url,
		isWorking: () => index.isWorking(),
		changed: (state) => broadcast(push("away.changed", state)),
	});
	void migrateSettled(agentDir, index);
	// pi's shared state changed, here or in the host `from`: every page and every other host hears of it.
	const changed = (what: Events["global.changed"]["what"], from?: Host) => {
		if (what === "settings") applyHttpSettings(settings());
		broadcast(push("global.changed", { what }));
		hosts.changed(what, from);
	};
	const ptys = new Ptys(env, (session) => broadcast(push("pty.changed", { session })));
	const hosts = new Hosts(hostEntry, env, index, changed, broadcast, hostHandlers(ptys));
	const unwatchKeybindings = watchKeybindings(agentDir, () => changed("keybindings"));
	const unwatchModels = watchModels(agentDir, () => changed("models"));
	const deviceId = () => settings().getOrCreateDeviceId();
	const logins = new Logins(runtime, deviceId, async (provider) => {
		changed("auth");
		// The provider's own catalog may list more once it is signed in; a default model is chosen among them.
		await runtime.refresh({ providers: [provider], signal: AbortSignal.timeout(15_000) }).catch(() => {});
		const model = await defaultAfterSignIn(runtime, agentDir, provider);
		if (model) changed("settings");
		changed("models");
		return model;
	});
	const table = handlers({
		agentDir,
		launchFolder,
		index,
		hosts,
		runtime,
		logins,
		trust: new Trust(agentDir),
		ptys,
		away,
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
	const url = `${origins[0]}/?token=${site.token}`;
	// Whatever a request is made of, it ends that request and nothing else.
	http.on("request", (request, response) => void serve(site, request, response).catch(() => response.destroy()));

	const sockets = new WebSocketServer({ noServer: true });
	http.on("upgrade", (request, socket, head) => {
		const { origin } = request.headers;
		// A browser names the page that opens a socket; only this server's own page may. Other programs name none.
		// The cookie alone opens nothing: every other server on this machine is sent it too (http.ts).
		const allowed =
			request.url === "/ws" &&
			isOwnHost(request, site) &&
			hasCookie(request, site) &&
			offersToken(request, site) &&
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
				const response = await answer(data.toString(), page, table, (request) => {
					if (SPOKEN.has(request.method)) away.spoke();
					return hosts.relay(request, page);
				});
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
		url,
		close: async () => {
			// The listener goes first. Hosts take seconds to end, and a server that still answered meanwhile would be
			// taken for a running one by a page that reloads or an app that starts.
			http.close();
			http.closeAllConnections();
			for (const socket of sockets.clients) socket.terminate();
			index.close();
			unwatchKeybindings();
			unwatchModels();
			ptys.closeAll();
			await away.close();
			await hosts.stopAll();
			await runtime.settleCredentialWrites();
		},
	};
}
