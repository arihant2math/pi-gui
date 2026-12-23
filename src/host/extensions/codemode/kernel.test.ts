// The kernel against a fake host: cells, background tasks and the calls between the two over the socket, and the
// terminal beside them. After the owner's pip/codemode/tests/kernel.test.ts.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { stripVTControlCharacters } from "node:util";
import { type CellResult, Kernel, type OutputItem, type TaskReport } from "./kernel.ts";

/** Everything printed to the console, in order. */
const out = (items: OutputItem[]) =>
	items.flatMap((item) => (item.type === "text" && item.kind === "console" ? [item.text] : [])).join("");
const texts = (items: OutputItem[]) =>
	items.flatMap((item) => (item.type === "text" && item.kind === "text" ? [item.text] : []));

const reports: TaskReport[] = [];
const waiters: (() => void)[] = [];
const calls: { method: string; args: unknown }[] = [];
/** What the terminal showed. */
let shown = "";
/** How many typed lines have run. */
let typed = 0;

const wake = () => {
	for (const waiter of waiters.splice(0)) waiter();
};

const kernel: Kernel = new Kernel({
	cwd: tmpdir(),
	hooks: {
		async rpc(method, args, _owner, signal) {
			calls.push({ method, args });
			wake();
			const { name, args: toolArgs } = args as { name: string; args: { ms?: number; text?: string } };
			if (name === "fail") throw new Error("tool failed");
			if (name === "slow") {
				await new Promise<void>((resolve, reject) => {
					const timer = setTimeout(resolve, toolArgs.ms ?? 1000);
					signal.addEventListener("abort", () => {
						clearTimeout(timer);
						reject(new Error("aborted"));
					});
				});
			}
			if (name === "map") return new Map([["bytes", new Uint8Array([1, 2, 3])]]);
			return `echo:${toolArgs?.text ?? ""}`;
		},
		onTaskDone(report) {
			reports.push(report);
			wake();
		},
		onOutput(data) {
			shown += data;
			wake();
		},
		onLine: (code) =>
			void kernel.run(code, { timeoutMs: 5_000 }).then(() => {
				typed++;
				wake();
			}),
	},
});

after(() => kernel.kill());

async function until<T>(read: () => T | undefined): Promise<T> {
	for (;;) {
		const found = read();
		if (found !== undefined) return found;
		await new Promise<void>((resolve) => waiters.push(resolve));
	}
}

const report = (name: string) => until(() => reports.find((each) => each.name === name));

/** Waits until the terminal has shown `text` after `from`, colours aside. */
const showing = (text: string, from = 0) =>
	until(() => (stripVTControlCharacters(shown.slice(from)).includes(text) ? true : undefined));

const run = async (code: string, timeoutMs = 5_000, signal?: AbortSignal) => {
	const result = await kernel.run(code, {
		timeoutMs,
		...(signal ? { signal } : {}),
		catalog: [{ name: "echo", description: "echoes" }],
	});
	return { ...result, text: out(result.output), late: out(result.lateOutput) } as CellResult & {
		text: string;
		late: string;
	};
};

/** The kernels' directories in the temporary directory. */
const kernelDirs = () => readdirSync(tmpdir()).filter((name) => name.startsWith("pi-gui-kernel-"));

test("exports persist across cells, plain consts don't; TypeScript runs; an error fails the cell", async () => {
	const first = await run(`export const kept: number = 41; const local = 1; console.log("hi")`);
	assert.equal(first.status, "ok");
	assert.equal(first.text, "hi\n");
	assert.equal((await run(`console.log(kept + 1, typeof local)`)).text, "42 undefined\n");
	const failed = await run(`console.log("before"); throw new Error("boom")`);
	assert.equal(failed.status, "error");
	assert.equal(failed.text, "before\n");
	assert.match(failed.error!, /boom/);
});

test("the terminal shows output as it is written, in colours; the agent's copy is plain", async () => {
	const from = shown.length;
	const result = await run(
		`console.log({ answer: 42 }); process.stdout.write("\\x1b[31mred\\x1b[39m\\n"); return "done"`,
	);
	assert.equal(result.text, "{ answer: 42 }\nred\n");
	assert.deepEqual(texts(result.output), ["done"]);
	await showing("done", from);
	const terminal = shown.slice(from);
	assert.match(terminal, /answer: \x1b\[33m42\x1b\[39m/, "the console colours for a terminal");
	assert.ok(terminal.includes("\x1b[31mred\x1b[39m\r\n"), "what a script writes arrives as written");
});

test("a child process with inherited stdio gets the terminal", async () => {
	const from = shown.length;
	const result = await run(
		`import { spawnSync } from "node:child_process";\n` +
			`spawnSync(process.execPath, ["-e", "console.log('child tty', process.stdout.isTTY, process.stdin.isTTY)"], { stdio: "inherit" })`,
	);
	assert.equal(result.status, "ok");
	await showing("child tty true true", from);
	assert.equal(result.text, "", "what such a child writes is the person's alone");
});

test("a typed line runs as a cell and shows its value", async () => {
	const from = shown.length;
	kernel.write("kept * 2\r");
	await showing("82", from);
	assert.ok(stripVTControlCharacters(shown.slice(from)).startsWith("kept * 2\r\n"), "the terminal echoes the line");
	kernel.write("export const typed = 7\r");
	await until(() => (typed === 2 ? true : undefined));
	assert.equal((await run(`console.log(typed)`)).text, "7\n");
});

test("Ctrl+C stops the script in the foreground and keeps the kernel", async () => {
	const pending = run(`await tools.slow({ ms: 10000 })`, 20_000);
	await until(() => ((calls.at(-1)?.args as { name?: string } | undefined)?.name === "slow" ? true : undefined));
	kernel.write("\x03");
	const result = await pending;
	assert.equal(result.status, "aborted");
	assert.match(result.error!, /Ctrl\+C/);
	assert.equal((await run(`console.log(kept)`)).text, "41\n");
});

test("calls go through the host, with values only a structured clone carries", async () => {
	const result = await run(
		`console.log(await tools.echo({ text: "x" })); await tools.fail({}).catch((e) => console.log("caught", e.message));\n` +
			`const map = await tools.map({}); console.log(map instanceof Map, map.get("bytes") instanceof Uint8Array);\n` +
			`console.log(ALL_TOOLS.map((t) => t.name).join()); await api("echo", { query: "x" })`,
	);
	assert.equal(result.text, "echo:x\ncaught tool failed\ntrue true\necho\n");
	assert.deepEqual(calls.at(-4), { method: "callTool", args: { name: "echo", args: { text: "x" } } });
	assert.deepEqual(calls.at(-1), { method: "api", args: ["echo", { query: "x" }] });
});

test("a message larger than one read of the socket arrives whole", async () => {
	const result = await run(
		`return "x".repeat(3_000_000).length + (await tools.echo({ text: "y".repeat(3_000_000) })).length`,
	);
	assert.deepEqual(texts(result.output), ["6000005"]);
});

test("a kernel that cannot start fails its cells", async () => {
	const execPath = process.execPath;
	process.execPath = join(tmpdir(), "no-such-node");
	const unstarted = new Kernel({ cwd: tmpdir(), hooks: { rpc: async () => null, onTaskDone() {} } });
	try {
		const result = await unstarted.run(`console.log(1)`, { timeoutMs: 5000 });
		assert.equal(result.status, "killed");
		assert.match(result.error!, /could not start/);
		assert.equal(unstarted.alive, false);
	} finally {
		process.execPath = execPath;
	}
});

test("background tasks report their value and their own output", async () => {
	const result = await run(
		`export const p = background("job", async () => { console.log("from job"); await new Promise((r) => setTimeout(r, 200)); return { answer: 42 }; }); console.log("cell done")`,
	);
	assert.equal(result.text, "cell done\n");
	const job = await report("job");
	assert.equal(job.status, "ok");
	assert.equal(out(job.output), "from job\n");
	assert.match(job.value!, /answer: 42/);
	assert.equal((await run(`console.log((await p).answer)`)).text, "42\n");
});

test("a cell past its timeout moves to the background", async () => {
	const result = await run(
		`console.log("start"); await new Promise((r) => setTimeout(r, 600)); console.log("end"); export const late = "yes"`,
		200,
	);
	assert.equal(result.status, "backgrounded");
	assert.match(result.task!, /^cell\d+$/);
	assert.equal(result.text, "start\n");
	const task = await report(result.task!);
	assert.equal(task.status, "ok");
	assert.equal(out(task.output), "end\n");
	assert.equal((await run(`console.log(late)`)).text, "yes\n");
});

test("output after a cell ends shows up with the next cell", async () => {
	await run(`setTimeout(() => console.log("stray"), 100)`);
	await new Promise((resolve) => setTimeout(resolve, 300));
	const next = await run(`console.log("next")`);
	assert.equal(next.late, "stray\n");
	assert.equal(next.text, "next\n");
});

test("the host lists and cancels tasks, and a cancelled task's calls stop", async () => {
	await run(`background("held", () => tools.slow({ ms: 10000 }))`);
	assert.ok(kernel.tasks.some((task) => task.name === "held"));
	assert.equal(kernel.taskOf({ kind: "task", name: "held" }), "held");
	assert.equal(kernel.cancel("held"), true);
	assert.equal((await report("held")).status, "cancelled");
	assert.equal(kernel.cancel("held"), false);
});

test("aborting a cell keeps the kernel", async () => {
	const controller = new AbortController();
	const pending = run(`await tools.slow({ ms: 10000 })`, 20_000, controller.signal);
	setTimeout(() => controller.abort(), 200);
	assert.equal((await pending).status, "aborted");
	assert.equal((await run(`console.log(typeof kept)`)).text, "number\n");
});

test("text(), return and exit(); return works alongside imports and exports", async () => {
	const result = await run(`text("a"); text({ b: 1 }); console.log("log"); return [1, 2]`);
	assert.equal(result.status, "ok");
	assert.deepEqual(texts(result.output), ["a", '{"b":1}', "[1,2]"]);
	assert.equal(result.text, "log\n");
	const withImport = await run(`import { join } from "node:path";\nif (true) return join("a", "b");`);
	assert.deepEqual(texts(withImport.output), ["a/b"]);
	const exited = await run(`console.log("before"); exit(); console.log("after")`);
	assert.equal(exited.status, "ok");
	assert.equal(exited.text, "before\n");
	const both = await run(
		`export const both = 1;\nexport function twice(n: number) { return n * 2 }\nconst hidden = 3;\nexport { hidden as shown };\nreturn "done"`,
	);
	assert.deepEqual(texts(both.output), ["done"]);
	assert.equal((await run(`console.log(both, twice(2), shown, typeof hidden)`)).text, "1 4 3 undefined\n");
});

test("store() and load()", async () => {
	const writes: [string, unknown][] = [];
	const storeKernel = new Kernel({
		cwd: tmpdir(),
		hooks: { rpc: async () => null, onTaskDone() {}, onStoreWrite: (key, value) => writes.push([key, value]) },
	});
	try {
		const result = await storeKernel.run(
			`console.log(load("kept")); store("n", { x: 1 }); store("kept", undefined); console.log(load("n").x, load("kept"))`,
			{ timeoutMs: 5000, store: { kept: "old" } },
		);
		assert.equal(out(result.output), "old\n1 undefined\n");
		assert.deepEqual(writes, [
			["n", { x: 1 }],
			["kept", undefined],
		]);
	} finally {
		storeKernel.kill();
	}
});

test("a blocked event loop gets the kernel killed, and the next cell starts fresh", async () => {
	await run(`background("doomed", () => new Promise(() => {}))`);
	const result = await run(`while (true) {}`, 200);
	assert.equal(result.status, "killed");
	assert.match(result.error!, /blocked/);
	assert.equal((await report("doomed")).status, "killed");
	assert.equal((await run(`console.log(typeof kept)`)).text, "undefined\n");
});

test("a kernel's files live in the temporary directory and go with it; a dead host's are removed", async () => {
	const stale = join(tmpdir(), "pi-gui-kernel-999999999-stale");
	mkdirSync(stale, { recursive: true });
	const other = new Kernel({ cwd: tmpdir(), hooks: { rpc: async () => null, onTaskDone() {} } });
	await other.run(`0`, { timeoutMs: 5000 });
	assert.equal(existsSync(stale), false);
	const mine = kernelDirs().filter((name) => name.startsWith(`pi-gui-kernel-${process.pid}-`));
	assert.equal(mine.length, 2, "one per running kernel");
	assert.deepEqual(readdirSync(join(tmpdir(), mine[0])), [], "a cell's file is gone once it ran");
	other.kill();
	assert.equal(kernelDirs().filter((name) => name.startsWith(`pi-gui-kernel-${process.pid}-`)).length, 1);
});
