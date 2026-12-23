// The MCP servers section's fixtures: over a session, with servers in every state (connected with tools, connecting,
// failed with what the server wrote, waiting for a sign-in, dropped, off, the built-in one); without a session, what
// mcp.json says; none configured; loading and failed. Over the session an act is taken as the host takes it.

import { useState } from "react";
import type { McpServerInfo, McpServers } from "../../../protocol/session.ts";
import { snapshot } from "../../conversation/fixtures/build.ts";
import { type Answers, type FakeServer, fails } from "../../fixtures/fake-server.ts";
import { defineFixture } from "../../fixtures/fixtures.ts";
import { FixtureWorld } from "../../fixtures/world.tsx";
import { HOME, INFO } from "../../models/fixture-data.ts";
import { useOpenSession } from "../../stores/open-sessions.ts";
import { SettingsModal } from "../settings-modal.tsx";

const USER_FILE = `${HOME}/.pi/agent/mcp.json`;
const PROJECT_FILE = "/Users/sam/code/webshop/.pi/mcp.json";

const server = (name: string, patch: Partial<McpServerInfo> = {}): McpServerInfo => ({
	name,
	scope: "user",
	file: USER_FILE,
	override: undefined,
	transport: "stdio",
	target: `npx -y @example/${name}-mcp`,
	enabled: true,
	state: "connected",
	error: undefined,
	exposure: "codemode",
	tools: [],
	oauth: false,
	signIn: undefined,
	...patch,
});

const tool = (name: string, description: string, exposure: McpServerInfo["exposure"] = "codemode") => ({
	name,
	description,
	exposure,
});

const SERVERS: McpServerInfo[] = [
	server("github", {
		tools: [
			tool("create_issue", "Open an issue in a repository."),
			tool("list_pull_requests", "List a repository's pull requests, newest first."),
			tool("merge_pull_request", "Merge a pull request.", "hidden"),
		],
	}),
	server("docs", {
		transport: "http",
		target: "https://mcp.example.invalid/docs",
		state: "needs-auth",
		oauth: true,
	}),
	server("postgres", {
		scope: "project",
		file: PROJECT_FILE,
		target: "uvx postgres-mcp --db webshop_dev",
		state: "failed",
		error: 'MCP error -32000: Connection closed\npsycopg.OperationalError: connection to server at "localhost", port 5432 failed: Connection refused',
	}),
	server("sentry", { transport: "http", target: "https://mcp.sentry.example.invalid/mcp", state: "connecting" }),
	server("browser", { state: "disconnected", error: "Connection closed", exposure: "direct" }),
	server("figma", { enabled: false, state: "disabled", override: PROJECT_FILE, exposure: "deferred" }),
	server("pi-gui", {
		scope: "extension",
		file: undefined,
		transport: "http",
		target: "http://127.0.0.1:4810/mcp",
		tools: [
			tool("show_canvas", "Show something beside the conversation."),
			tool("ask", "Ask the person a question and wait for the answer."),
			tool("notify", "Tell the person one line."),
		],
	}),
];

const LIVE: McpServers = { servers: SERVERS, userFile: USER_FILE, projectFile: PROJECT_FILE, errors: [] };

/** `LIVE` as mcp.json alone says it: nothing connected, no built-in server, no tools. */
const CONFIGURED: McpServers = {
	...LIVE,
	projectFile: undefined,
	servers: SERVERS.filter(({ scope }) => scope === "user").map((each) => ({
		...each,
		state: each.enabled ? "unknown" : "disabled",
		error: undefined,
		tools: [],
	})),
	errors: [`${USER_FILE}: server "old-sse": legacy SSE servers are not supported`],
};

/** The modal over the session it follows, as the app's session screen does. */
function OverSession({ session }: { session: string }) {
	useOpenSession(session);
	return <SettingsModal />;
}

/** The section over a live session whose servers take acts as a host's do. */
function Live() {
	const [world] = useState(() => {
		let mcp = LIVE;
		let fake: FakeServer | undefined;
		let seq = 100;
		const start = snapshot("mcp", [], { mcp, projectTrusted: true });
		const set = (name: string, patch: Partial<McpServerInfo>) => {
			mcp = { ...mcp, servers: mcp.servers.map((each) => (each.name === name ? { ...each, ...patch } : each)) };
			const event = {
				conversation: "main" as const,
				seq: ++seq,
				type: "state" as const,
				patch: { mcp },
				cleared: [],
			};
			fake?.push("session.event", event, start.sessionId);
		};
		const answers: Answers = {
			"global.info": () => INFO,
			"sessions.open": () => start,
			"global.trust": () => ({
				trusted: true,
				needsDecision: false,
				hasResources: true,
				saved: { path: "/Users/sam/code", trusted: true, own: false },
			}),
			"session.mcpAct": async ({ server: name, act }) => {
				if (act === "signIn") {
					set(name, { signIn: { url: "https://mcp.example.invalid/authorize?state=9c1" } });
					return new Promise<null>(() => {});
				}
				if (act === "cancelSignIn") set(name, { signIn: undefined });
				if (act === "signOut") set(name, { state: "needs-auth", tools: [] });
				if (act !== "reconnect") return null;
				if (name === "postgres") throw new Error("MCP error -32000: Connection closed");
				set(name, { state: "connected", error: undefined });
				return null;
			},
			"global.setMcpServer": ({ name, enabled, exposure }) => {
				const now = mcp.servers.find((each) => each.name === name);
				const on = enabled ?? now?.enabled ?? true;
				set(name, { enabled: on, state: on ? "connecting" : "disabled", exposure: exposure ?? now?.exposure });
				return null;
			},
			"session.reload": () => null,
		};
		return {
			answers,
			session: start.sessionId,
			take: (given: FakeServer) => {
				fake = given;
			},
		};
	});
	return (
		<FixtureWorld answers={world.answers} href={`/s/${world.session}?settings=mcp`}>
			{(given) => {
				world.take(given);
				return <OverSession session={world.session} />;
			}}
		</FixtureWorld>
	);
}

const section = (answers: Answers) => (
	<FixtureWorld answers={{ "global.info": () => INFO, ...answers }} href="/?settings=mcp">
		<SettingsModal />
	</FixtureWorld>
);

defineFixture({ id: "settings/mcp", render: () => <Live /> });
defineFixture({
	id: "settings/mcp without a session",
	render: () => section({ "global.mcpServers": () => CONFIGURED }),
});
defineFixture({
	id: "settings/mcp none",
	render: () => section({ "global.mcpServers": () => ({ ...CONFIGURED, servers: [], errors: [] }) }),
});
defineFixture({ id: "settings/mcp loading", render: () => section({}) });
defineFixture({
	id: "settings/mcp failed",
	render: () => section({ "global.mcpServers": fails("Couldn't list the MCP servers.") }),
});
