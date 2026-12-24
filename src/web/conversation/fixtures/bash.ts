// The person's own `!` commands: one that worked, one that failed, one kept out of the context, and as events one
// running with its output so far.

import type { AgentMessage } from "../../../protocol/session.ts";
import { activity, assistant, clock, entries, events, snapshot, system, text, user } from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

type BashExecutionMessage = Extract<AgentMessage, { role: "bashExecution" }>;

const t = clock();

function ran(
	at: number,
	command: string,
	output: string,
	patch: Partial<BashExecutionMessage> = {},
): BashExecutionMessage {
	return {
		role: "bashExecution",
		command,
		output,
		exitCode: 0,
		cancelled: false,
		truncated: false,
		timestamp: at,
		excludeFromContext: false,
		...patch,
	};
}

const before = snapshot(
	"bash",
	entries(
		system(t(0)),
		user(t(0), "Which branch has the new checkout?"),
		assistant(t(1), [
			text(
				"I can't tell without looking. Run `git branch -a` with `!` and I'll read it with you, or ask me to look.",
			),
		]),
		ran(
			t(20),
			"git branch -l --all",
			"* main\n  checkout-v2\n  remotes/origin/HEAD -> origin/main\n  remotes/origin/checkout-v2\n  remotes/origin/main\n",
		),
		ran(t(14), "grep -c TODO src/checkout/steps.ts", "grep: src/checkout/steps.ts: No such file or directory\n", {
			exitCode: 2,
		}),
		ran(
			t(9),
			"cat .env.example",
			"DATABASE_URL=postgres://localhost:5432/webshop\nPAYMENTS_KEY=\nSESSION_SECRET=\n",
			{
				excludeFromContext: true,
			},
		),
	),
);

/** The person's own commands, the last one running. */
export const bash: ConversationFixture = {
	id: "bash",
	title: "Shell commands of the person's",
	snapshot: before,
	events: events(
		before,
		{ activity: activity({ bash: "npm run build" }) },
		{ type: "bash_execution_update", delta: "\n> webshop@2.14.0 build\n> vite build\n\n" },
		{ type: "bash_execution_update", delta: "vite v7.2.1 building for production...\n" },
		{ type: "bash_execution_update", delta: "transforming (212) src/checkout/payment.tsx\n" },
	),
};
