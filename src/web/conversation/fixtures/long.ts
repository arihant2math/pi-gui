// A very long conversation, generated: about 400 turns of mixed shapes (short and long answers, runs of one to thirty
// tool calls), the same every time.

import type { ToolCall, ToolResultMessage } from "@earendil-works/pi-ai";
import {
	assistant,
	callId,
	clock,
	entries,
	type Item,
	snapshot,
	system,
	text,
	thinking,
	toolCall,
	toolResult,
	user,
} from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const TURNS = 400;

const AREAS = ["cart", "checkout", "orders", "search", "catalog", "accounts", "shipping", "payments"];
const FILES = ["service.ts", "types.ts", "routes.ts", "validate.ts", "format.ts", "store.ts"];
const ASKS = [
	(area: string) => `Why is the ${area} page slow on first load?`,
	(area: string) => `Add a test for the empty state in ${area}.`,
	(area: string) => `Rename the helpers in src/${area} so they say what they return.`,
	(area: string) => `What does src/${area}/store.ts cache, and for how long?`,
	(area: string) => `The ${area} API returns 500 when the id is malformed. It should be 400.`,
	(area: string) => `Clean up the unused exports in ${area}.`,
	(area: string) => `Explain how ${area} talks to the database.`,
	(area: string) => `Run the ${area} tests and fix what fails.`,
];
const THOUGHTS = [
	"I'll look at what's there before changing anything.",
	"The tests will say what the current behaviour is meant to be.",
	"Two places do this; I should check they agree.",
	"That output is shorter than I expected, so the filter may be dropping rows.",
];
const NOTES = [
	"That confirms it. Now the callers.",
	"The types are fine; the route is where it goes wrong.",
	"One more place to check.",
];

/** A random number generator that gives the same numbers for the same seed (mulberry32). */
function seeded(seed: number): () => number {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

const random = seeded(2026);
const t = clock();

function below(count: number): number {
	return Math.floor(random() * count);
}

function pick<T>(from: readonly T[]): T {
	return from[below(from.length)]!;
}

function code(lines: number, from: number): string {
	return Array.from({ length: lines }, (_, n) => `export const value${from + n} = compute(${from + n});`).join("\n");
}

/** A call of a tool picked at random on `area`, with what it gave. */
function step(area: string, n: number): { call: ToolCall; result: (at: number) => ToolResultMessage } {
	const path = `src/${area}/${pick(FILES)}`;
	const id = callId(`long ${n}`);
	const kind = random();
	if (kind < 0.4) {
		const command = pick([`npm test -- ${area}`, "npm run lint", "git status --short", `wc -l src/${area}/*.ts`]);
		const call = toolCall(id, "bash", { command });
		const failed = random() < 0.06;
		const output = failed
			? `✖ ${area} handles a malformed id (2.1ms)\n\nℹ tests 14\nℹ pass 13\nℹ fail 1\n\nCommand exited with code 1`
			: `ℹ tests ${8 + below(30)}\nℹ pass ${8 + below(30)}\nℹ fail 0\n`;
		return { call, result: (at) => toolResult(at, call, output, { isError: failed, durationMs: 200 + below(4000) }) };
	}
	if (kind < 0.7) {
		const whole = random() < 0.5;
		const offset = 1 + below(200);
		const call = toolCall(id, "read", whole ? { path } : { path, offset, limit: 40 });
		return {
			call,
			result: (at) => toolResult(at, call, code(6 + below(30), whole ? 1 : offset), { durationMs: 1 + below(6) }),
		};
	}
	if (kind < 0.85) {
		const call = toolCall(id, "grep", { pattern: `${area}[A-Z]\\w+`, path: "src" });
		const found = Array.from(
			{ length: 2 + below(8) },
			(_, m) => `${area}/${pick(FILES)}:${10 + m * 7}: const ${area}Value = load();`,
		);
		return { call, result: (at) => toolResult(at, call, found.join("\n"), { durationMs: 8 + below(40) }) };
	}
	if (kind < 0.95) {
		const line = 10 + below(80);
		const call = toolCall(id, "edit", {
			path,
			edits: [{ oldText: "\treturn value;\n", newText: "\treturn value ?? fallback;\n" }],
		});
		const details = {
			diff: `     ...\n ${line - 1} function read() {\n-${line} \treturn value;\n+${line} \treturn value ?? fallback;\n ${line + 1} }\n     ...`,
			patch: `--- ${path}\n+++ ${path}\n@@ -${line - 1},3 +${line - 1},3 @@\n function read() {\n-\treturn value;\n+\treturn value ?? fallback;\n }\n`,
			firstChangedLine: line,
		};
		return {
			call,
			result: (at) =>
				toolResult(at, call, `Successfully replaced 1 block(s) in ${path}.`, { details, durationMs: 3 }),
		};
	}
	const call = toolCall(id, "write", {
		path: path.replace(".ts", ".test.ts"),
		content: `import { test } from "node:test";\n\n${code(8, 1)}\n`,
	});
	return {
		call,
		result: (at) => toolResult(at, call, `Successfully wrote to ${call.arguments.path}`, { durationMs: 2 }),
	};
}

function longAnswer(area: string): string {
	return `Three things happen when the ${area} page loads.\n\n1. The route handler in \`src/${area}/routes.ts\` validates the query.\n2. \`store.ts\` reads from the cache, and on a miss from the database.\n3. \`format.ts\` turns rows into what the page shows.\n\nThe second step is the slow one on a cold cache:\n\n\`\`\`ts\nconst rows = await db.query(sql, [customerId]);\ncache.set(key, rows, { ttl: 60 });\n\`\`\`\n\nThe query has no index on \`customer_id\`, so it scans the table. Adding one brings the first load from about 900 ms to 40 ms; later loads were already fast.`;
}

function turns(): Item[] {
	const items: Item[] = [system(t(0))];
	let calls = 0;
	for (let turn = 0; turn < TURNS; turn++) {
		const area = pick(AREAS);
		items.push(user(t(20 + below(400)), pick(ASKS)(area)));
		const shape = random();
		if (shape >= 0.3) {
			const size = random();
			let left = size < 0.7 ? 1 + below(5) : size < 0.93 ? 6 + below(10) : 16 + below(15);
			while (left > 0) {
				const steps = Array.from({ length: Math.min(left, 1 + below(4)) }, () => step(area, calls++));
				left -= steps.length;
				const lead = random();
				items.push(
					assistant(t(1 + below(3)), [
						...(lead < 0.4 ? [thinking(pick(THOUGHTS))] : lead < 0.6 ? [text(pick(NOTES))] : []),
						...steps.map((each) => each.call),
					]),
				);
				for (const each of steps) items.push(each.result(t(1 + below(5))));
			}
		}
		const short = `Done. The change is in \`src/${area}\`, and the ${area} tests pass.`;
		items.push(assistant(t(1 + below(3)), [text(shape < 0.3 && shape >= 0.2 ? longAnswer(area) : short)]));
	}
	return items;
}

/** A very long conversation. */
export const long: ConversationFixture = {
	id: "long",
	title: "A very long conversation",
	snapshot: snapshot("long", entries(...turns())),
};
