// codemode on its kernel, through the real host: what the agent gets back from a script, what the Kernel pane is told
// meanwhile, and background tasks from their start to the report that wakes the agent.

import assert from "node:assert/strict";
import { readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import type { Kernel, SessionEvent } from "../../src/protocol/session.ts";
import { calls, installExtension, messagesOf, says, startHost, type TestHost } from "./harness.ts";

type Output = Extract<SessionEvent, { type: "kernel_output" }>;

/** The text of the next script's result. */
async function result(host: TestHost): Promise<string> {
	// A script's own calls end too; theirs are not this.
	const ended = await host.until(
		(event) =>
			event.type === "agent" && event.event.type === "tool_execution_end" && event.event.toolName === "codemode",
	);
	const { result } = (ended as Extract<SessionEvent, { type: "agent" }>).event as {
		result: { content: { text?: string }[] };
	};
	return result.content.map((part) => part.text).join("");
}

/** What the kernel's terminal showed so far, colours aside. */
function shown(host: TestHost): string {
	const output = host.events.filter((event): event is Output => event.type === "kernel_output");
	return stripVTControlCharacters(output.map((event) => event.data).join(""));
}

/** Waits until the kernel's terminal has shown `text`. */
async function showing(host: TestHost, text: string): Promise<void> {
	while (!shown(host).includes(text)) await sleep(10);
}

/** The kernel's state once `match` accepts it, whenever the host said so: `until` would pass over other events. */
async function kernelState(host: TestHost, match: (kernel: Kernel) => boolean): Promise<Kernel> {
	for (;;) {
		for (const event of host.events) {
			if (event.type === "state" && event.patch.kernel !== undefined && match(event.patch.kernel)) {
				return event.patch.kernel;
			}
		}
		await sleep(10);
	}
}

/** An extension whose provider has a classifier and an image model, which cost what they say. */
const PAID_PROVIDER = `
const usage = (total) => ({
	input: 10, output: 5, cacheRead: 0, cacheWrite: 0, totalTokens: 15,
	cost: { input: 0, output: total, cacheRead: 0, cacheWrite: 0, total },
});
const answer = ({ api, provider, id }, rest) =>
	Promise.resolve({ api, provider, model: id, stopReason: "stop", timestamp: Date.now(), ...rest });
const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
export default (pi) => pi.registerProvider("paid", {
	baseUrl: "http://localhost",
	apiKey: "none",
	classifiers: { judging: { classify: (model) => answer(model, { answers: {}, usage: usage(0.25) }) } },
	images: { painting: { generateImages: (model) => answer(model, { output: [], usage: usage(2) }) } },
	models: [
		{ type: "classifier", id: "judge", name: "Judge", api: "judging", input: ["text"], cost, contextWindow: 1000 },
		{ type: "image", id: "painter", name: "Painter", api: "painting", input: ["text"], output: ["image"], cost },
	],
});
`;

test("scripts share one kernel, and its terminal shows each with its output; typing and a reset reach it", async () => {
	const host = await startHost({
		replies: [
			calls("codemode", { code: `export const kept = 41;\nconsole.log("printed", { n: 1 });\nreturn kept + 1` }),
			calls("codemode", { code: `return typeof kept + " " + kept` }),
			says("Done."),
			calls("codemode", { code: `return typeof kept` }),
			says("Gone."),
		],
	});
	try {
		await host.request("session.prompt", { text: "Run two scripts" });
		const first = await result(host);
		assert.match(
			first,
			/^Script completed\nWall time [\d.]+ seconds\nOutput:\n42\n<console_output>\nprinted \{ n: 1 \}/,
		);
		assert.match(await result(host), /number 41/, "an export is a global of the next script");
		await host.agent("agent_settled");

		await showing(host, "number 41");
		const output = host.events.filter((event): event is Output => event.type === "kernel_output");
		assert.match(
			output[0].data,
			/^\x1b\[2mcell1\x1b\[22m\r\n/,
			"a script is announced by a dim line naming its cell",
		);
		assert.equal(output[0].at, 0);
		assert.match(
			shown(host),
			/cell1\r\nexport const kept = 41;\r\n[\s\S]*printed \{ n: 1 \}\r\n42\r\n\r\ncell2\r\nreturn typeof kept/,
		);
		assert.ok(
			output.some((event) => event.data.includes("\x1b[33m1\x1b[39m")),
			"output keeps a terminal's colours",
		);

		const replay = await host.request("session.kernelReplay", {});
		assert.equal(replay.data, output.map((event) => event.data).join(""));
		assert.equal(replay.end, output.at(-1)!.at + output.at(-1)!.data.length);
		const { state } = await host.request("session.snapshot", {});
		assert.equal(state.kernel.running, true);
		const commands = state.commands.map((command) => command.name);
		assert.ok(commands.includes("bg") && commands.includes("codemode-reset"), "pip's two commands are there");

		await host.request("session.kernelInput", { data: "kept * 2\r" });
		await showing(host, "kept * 2\r\n82");

		await host.request("session.kernelReset", {});
		await kernelState(host, (kernel) => !kernel.running);
		await showing(host, "Kernel was reset");
		await host.request("session.prompt", { text: "Again" });
		assert.match(await result(host), /undefined/, "a reset drops every global");
		await host.agent("agent_settled");
	} finally {
		await host.stop();
	}
});

test("/reload leaves exactly one kernel", async () => {
	const host = await startHost({ replies: [calls("codemode", { code: `return import.meta.dirname` }), says("Up.")] });
	try {
		await host.request("session.prompt", { text: "Start the kernel" });
		const dir = (await result(host)).split("\n").at(-1)!;
		await host.agent("agent_settled");

		// The person goes on typing while the session reloads, and after.
		let reloaded = false;
		const reloading = host.request("session.reload", {}).finally(() => {
			reloaded = true;
		});
		while (!reloaded) await host.request("session.kernelInput", { data: "\r" });
		await reloading;
		await host.request("session.kernelInput", { data: "\r" });

		// A kernel's directory is named after its host, and lives as long as the kernel does.
		const ofHost = basename(dir).replace(/[^-]+$/, "");
		assert.equal(readdirSync(dirname(dir)).filter((name) => name.startsWith(ofHost)).length, 1);
	} finally {
		await host.stop();
	}
});

test("a script past its timeout goes on as a task, and its report starts a turn", async () => {
	const code = `// @options: {"timeout_ms": 200}\nconsole.log("start");\nawait new Promise((resolve) => { globalThis.finish = resolve; });\nconsole.log("end");\nreturn "late"`;
	const host = await startHost({ replies: [calls("codemode", { code }), says("It runs."), says("It finished.")] });
	try {
		await host.request("session.prompt", { text: "Run something slow" });
		const moved = await result(host);
		assert.match(moved, /^Script moved to the background\n/);
		assert.match(moved, /start\n[\s\S]*continues as background task "cell1"/);
		assert.equal((await kernelState(host, (kernel) => kernel.tasks.length > 0)).tasks[0].name, "cell1");
		await host.agent("agent_settled");
		assert.equal((await messagesOf(host, "assistant")).at(-1)?.text, "It runs.");

		// Nobody prompts: the report of the finished task is what starts the next run.
		await host.request("session.kernelInput", { data: "finish()\r" });
		await host.agent("agent_start");
		await host.agent("agent_settled");
		assert.equal((await messagesOf(host, "assistant")).at(-1)?.text, "It finished.");
		const { entries, state } = await host.request("session.snapshot", {});
		const report = entries.find((entry) => entry.type === "custom_message" && entry.customType === "codemode-task");
		assert.ok(report?.type === "custom_message");
		assert.match(
			JSON.stringify(report.content),
			/Background task `cell1` finished after [\d.]+ seconds[\s\S]*late[\s\S]*end/,
		);
		assert.deepEqual((report.details as { tasks: { name: string; status: string }[] }).tasks[0].status, "ok");
		assert.deepEqual(state.kernel, { running: true, tasks: [] });
		assert.match(
			shown(host),
			/cell1 continues in the background\r\n[\s\S]*end\r\nlate\r\n[\s\S]*cell1 finished after/,
		);
	} finally {
		await host.stop();
	}
});

test("a task shows what it is doing, and cancelling it from the page tells the agent who did", async () => {
	const code = `background("waiter", (signal) => tools.bash({ command: "sleep 30" }));\nreturn "started"`;
	const host = await startHost({ replies: [calls("codemode", { code }), says("Waiting."), says("Understood.")] });
	try {
		await host.request("session.prompt", { text: "Wait in the background" });
		const { tasks } = await kernelState(host, (kernel) => kernel.tasks.some((task) => task.activity !== undefined));
		assert.equal(tasks[0].name, "waiter");
		assert.match(tasks[0].activity!, /^bash .*sleep 30/);
		await host.agent("agent_settled");

		await host.request("session.cancelTask", { name: "waiter" });
		await host.agent("agent_start");
		await host.agent("agent_settled");
		await assert.rejects(host.request("session.cancelTask", { name: "waiter" }), /no longer running/);
		const { entries, state } = await host.request("session.snapshot", {});
		const report = entries.find((entry) => entry.type === "custom_message" && entry.customType === "codemode-task");
		assert.match(JSON.stringify(report), /Background task `waiter` was cancelled[\s\S]*Cancelled by the user/);
		assert.deepEqual(state.kernel.tasks, []);
	} finally {
		await host.stop();
	}
});

/** An extension whose image model takes its time, and answers with the options it was given and how many calls ran at once. */
const PAINTER = `
let running = 0;
let most = 0;
const generateImages = async ({ api, provider, id }, _context, { aspectRatio, size }) => {
	most = Math.max(most, ++running);
	await new Promise((resolve) => setTimeout(resolve, 100));
	running--;
	const text = JSON.stringify({ aspectRatio, size, most });
	return { api, provider, model: id, output: [{ type: "text", text }], stopReason: "stop", timestamp: Date.now() };
};
const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
export default (pi) => pi.registerProvider("studio", {
	baseUrl: "http://localhost",
	apiKey: "none",
	images: { painting: { generateImages } },
	models: [{ type: "image", id: "painter", name: "Painter", api: "painting", input: ["text"], output: ["image"], cost }],
});
`;

test("models.generateImages passes its options on and refuses others, and four calls of a script run at once", async () => {
	const paint = `const paint = async (options) => (await models.generateImages({ provider: "studio", id: "painter" }, { input: [{ type: "text", text: "A cat" }] }, options)).output[0].text;\n`;
	const refused = (options: string) => `await paint(${options}).catch((error) => error.message)`;
	const host = await startHost({
		replies: [
			calls("codemode", { code: `${paint}return paint({ aspectRatio: "16:9", size: "2K" })` }),
			calls("codemode", { code: `${paint}return [${refused(`{ quality: "high" }`)}, ${refused("{ size: 2 }")}]` }),
			calls("codemode", {
				code: `${paint}return (await Promise.all(Array.from({ length: 10 }, () => paint()))).at(-1)`,
			}),
			says("Painted."),
		],
		prepare: ({ agentDir }) => installExtension(agentDir, PAINTER),
	});
	try {
		await host.request("session.prompt", { text: "Paint" });
		assert.match(await result(host), /\{"aspectRatio":"16:9","size":"2K","most":1\}/);
		assert.match(await result(host), /does not accept options\.quality.*options\.size must be a non-empty string/);
		assert.match(await result(host), /\{"most":4\}/);
		await host.agent("agent_settled");
	} finally {
		await host.stop();
	}
});

test("a call to a tool of an MCP server that is still connecting waits for it", async () => {
	const server = fileURLToPath(new URL("./mcp-server.ts", import.meta.url));
	const code = `const made = await tools.mcp__notes__add_note({});\nreturn made.content[0].text + " " + (await api("notes")).includes("list_notes")`;
	const host = await startHost({
		replies: [calls("codemode", { code }), says("Noted.")],
		prepare: ({ agentDir }) => {
			// A server that takes its time to start.
			const args = ["-e", "setTimeout(() => import(process.argv[1]), 1000)", server];
			writeFileSync(
				join(agentDir, "mcp.json"),
				JSON.stringify({ mcpServers: { notes: { command: process.execPath, args } } }),
			);
		},
	});
	try {
		await host.request("session.prompt", { text: "Add a note" });
		assert.match(await result(host), /^Script completed\n[\s\S]*done true/);
		await host.agent("agent_settled");
	} finally {
		await host.stop();
	}
});

test("what models.classify and models.generateImages used is in the session's cost, waited for or not", async () => {
	const classify = `models.classify({ provider: "paid", id: "judge" }, { state: {}, questions: {} })`;
	const paint = `models.generateImages({ provider: "paid", id: "painter" }, { input: [{ type: "text", text: "A cat" }] })`;
	const host = await startHost({
		replies: [
			calls("codemode", { code: `return (await ${classify}).stopReason + " " + (await ${paint}).stopReason` }),
			calls("codemode", { code: `background("later", async () => (await ${classify}).stopReason)` }),
			says("It runs."),
			says("It finished."),
		],
		prepare: ({ agentDir }) => installExtension(agentDir, PAID_PROVIDER),
	});
	try {
		await host.request("session.prompt", { text: "Judge and paint" });
		assert.match(await result(host), /stop stop/);
		await host.agent("agent_settled");
		// The report of the background task starts the next run.
		await host.agent("agent_settled");
		const { entries, state } = await host.request("session.snapshot", {});
		assert.deepEqual(
			entries.flatMap((entry) =>
				entry.type === "usage" ? [[entry.kind, entry.provider, entry.model, entry.usage.cost.total]] : [],
			),
			[
				["classifier", "paid", "judge", 0.25],
				["image", "paid", "painter", 2],
				["classifier", "paid", "judge", 0.25],
			],
		);
		assert.equal(state.stats.cost, 2.5);
	} finally {
		await host.stop();
	}
});
