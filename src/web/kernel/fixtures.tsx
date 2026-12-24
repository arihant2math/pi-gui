// The kernel's fixtures: the Kernel pane beside a stand-in conversation before a session's first script, with scripts
// shown, with background tasks, after a reset, while its terminal's past is asked for and when that failed; and a
// conversation with a script that went on in the background, its report, and tasks still running.

import { useEffect, useState } from "react";
import type { Kernel, KernelTask } from "../../protocol/session.ts";
import {
	assistant,
	clock,
	entries,
	snapshot,
	text,
	toolCall,
	toolResult,
	user,
} from "../conversation/fixtures/build.ts";
import type { ConversationFixture } from "../conversation/fixtures/fixture.ts";
import { ConversationFixtureView } from "../conversation/fixtures/fixture-view.tsx";
import { conversationFixtures } from "../conversation/fixtures/index.ts";
import { type Answers, fails } from "../fixtures/fake-server.ts";
import { defineFixture } from "../fixtures/fixtures.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { usePanes } from "../panes/panes.ts";
import { SessionPanes } from "../panes/session-panes.tsx";
import styles from "./fixtures.module.css";

const dim = (words: string) => `\x1b[2m${words}\x1b[22m`;
const keyword = (words: string) => `\x1b[35m${words}\x1b[39m`;
const string = (words: string) => `\x1b[32m${words}\x1b[39m`;
const number = (words: string) => `\x1b[33m${words}\x1b[39m`;

/** What a kernel's terminal showed: two scripts as the host announces them, with what they wrote. */
const scripts = [
	dim("cell1"),
	`${keyword("const")} status = ${keyword("await")} tools.bash({ command: ${string('"git status -sb"')} });`,
	`console.log(status);`,
	`${keyword("export")} ${keyword("const")} files = status.split(${string('"\\n"')}).length;`,
	`## main...origin/main`,
	` M src/cart/totals.ts`,
	`?? src/cart/totals.test.ts`,
	``,
	dim("cell2"),
	`${keyword("import")} { spawnSync } ${keyword("from")} ${string('"node:child_process"')};`,
	`spawnSync(${string('"npm"')}, [${string('"test"')}], { stdio: ${string('"inherit"')} });`,
	`${keyword("return")} { files, passed: ${keyword("true")} };`,
	``,
	`> webshop@2.4.0 test`,
	`> node --test`,
	``,
	`\x1b[32m✔\x1b[39m totals add up ${dim("(1.2ms)")}`,
	`\x1b[32m✔\x1b[39m a discount never goes below zero ${dim("(0.4ms)")}`,
	`\x1b[31m✖\x1b[39m rounding keeps two decimals ${dim("(2.9ms)")}`,
	`{ files: ${number("3")}, passed: ${number("true")} }`,
	``,
].join("\r\n");

const reset = `${scripts}\x1b[?1047l\x1b[!p\r\n${dim("Kernel was reset")}\r\n`;

const MINUTE = 60_000;

const tasks = (): KernelTask[] => [
	{ name: "build", startedAt: Date.now() - 4 * MINUTE, activity: "bash npm run build -- --watch" },
	{
		name: "review",
		startedAt: Date.now() - 2 * MINUTE,
		activity:
			"agent: Reading src/cart/totals.ts and its tests, then every caller of roundToCents across the checkout",
	},
	{ name: "cell7", startedAt: Date.now() - 20_000, activity: undefined },
];

/** A stand-in for the conversation, which opens the Kernel pane as a person would. */
function Conversation() {
	const panes = usePanes();
	useEffect(() => panes.open("kernel"), [panes]);
	return <p className={styles.conversation}>Run the tests and tell me what fails.</p>;
}

/** The Kernel pane of a session whose kernel is `kernel`, over a server answering `answers`. */
function Pane({ session, kernel, answers }: { session: string; kernel: Kernel; answers: Answers }) {
	const [world] = useState<Answers>(() => {
		const sample = conversationFixtures[0];
		if (sample === undefined) throw new Error("the kernel's fixtures need a conversation fixture");
		const state = { ...sample.snapshot.state, kernel };
		return {
			"sessions.open": ({ session }) => ({ ...sample.snapshot, sessionId: session, conversation: "main", state }),
			"sessions.close": () => null,
			"session.kernelInput": () => null,
			"session.kernelResize": () => null,
			"session.kernelReset": () => null,
			"session.cancelTask": () => null,
			...answers,
		};
	});
	return (
		<FixtureWorld answers={world} href={`/s/${encodeURIComponent(session)}`}>
			<div className={styles.window}>
				<SessionPanes conversation={<Conversation />} session={session} />
			</div>
		</FixtureWorld>
	);
}

function pane(name: string, kernel: () => Kernel, answers: Answers) {
	defineFixture({
		id: `kernel/${name}`,
		render: () => <Pane answers={answers} kernel={kernel()} session={`fixture kernel ${name}`} />,
	});
}

const showed = (data: string): Answers => ({ "session.kernelReplay": () => ({ data, end: data.length }) });

pane("no script yet", () => ({ running: false, tasks: [] }), showed(""));
pane("scripts", () => ({ running: true, tasks: [] }), showed(scripts));
pane("background tasks", () => ({ running: true, tasks: tasks() }), showed(scripts));
pane("after a reset", () => ({ running: false, tasks: [] }), showed(reset));
pane("loading", () => ({ running: true, tasks: [] }), {});
pane("couldn't load", () => ({ running: true, tasks: [] }), {
	"session.kernelReplay": fails("That session isn't open."),
});

const at = clock();
const build = toolCall("call_build", "codemode", {
	code: '// @options: {"timeout_ms": 5000}\n// Build the shop and say how large the bundle is\nconst built = await tools.bash({ command: "npm run build" });\nreturn built.split("\\n").at(-1);',
});
const told =
	"Background task `cell3` finished after 48.2 seconds.\nValue:\ndist/shop.js  412.8 kB\nOutput:\n<console_output>\n> webshop@2.4.0 build\n> vite build\n</console_output>";

const longName = "compare-the-bundle-with-the-one-of-the-last-release-and-list-every-module-that-grew-since-then";

/** A script that went on as a task, the task's report, one of a task with a long name, and two tasks still running. */
const report: ConversationFixture = {
	id: "kernel-report",
	title: "A background task's report",
	snapshot: snapshot(
		"kernel-report",
		entries(
			user(at(0), "How large is the bundle now?"),
			assistant(at(2), [build], { stopReason: "toolUse" }),
			toolResult(
				at(5),
				build,
				[
					{ type: "text", text: "Script moved to the background\nWall time 5.0 seconds\nOutput:\n" },
					{
						type: "text",
						text: '[Still running; it continues as background task "cell3". A message arrives when it finishes, so don\'t sleep or poll for it; its exports become globals then. cancel("cell3") aborts its signal.]',
					},
				],
				{ durationMs: 5012, details: { calls: [] } },
			),
			assistant(at(2), [text("The build is still running. I'll tell you its size when it's done.")]),
			{
				at: at(44),
				type: "custom_message",
				customType: "codemode-task",
				content: told,
				display: true,
				details: { tasks: [{ name: "cell3", status: "ok", durationMs: 48_200 }] },
			},
			assistant(at(2), [text("The bundle is 412.8 kB.")]),
			{
				at: at(20),
				type: "custom_message",
				customType: "codemode-task",
				content: `Background task \`${longName}\` failed after 25.0 seconds.\nError: boom`,
				display: true,
				details: { tasks: [{ name: longName, status: "error", durationMs: 25_000 }] },
			},
			assistant(at(2), [text("The comparison with the last release failed.")]),
		),
		{ kernel: { running: true, tasks: tasks().slice(0, 2) } },
	),
};

defineFixture({
	id: "kernel/a task's report",
	render: () => (
		<FixtureWorld>
			<ConversationFixtureView fixture={report} />
		</FixtureWorld>
	),
});
