// What the step of an `agent` or `send_message` call shows opened in the Steps pane: what the subagent was told, then
// what came of it (its report as Markdown, or why it failed and what it had written), its run in figures (its tool
// calls, its time, counting while it goes on, its cost) and the way to its conversation in a pane. What it does now
// is its step's second line. And the same way to its conversation from a script's call, at its line's end.

import { OpenInFullIcon } from "@earendil-works/elanor-icons-react/open-in-full";
import { Button, IconButton } from "@earendil-works/elanor-react";
import type { SubagentRun } from "../../protocol/session.ts";
import { AnswerMarkdown, type Call, CodeBlock, FailureLine, Part, type ToolCardCall } from "../conversation/index.ts";
import { usePanes } from "../panes/panes.ts";
import { agentCall, textArg } from "./agent-call.ts";
import styles from "./agent-detail.module.css";
import { Elapsed } from "./elapsed.tsx";
import { useKnownAgent } from "./known-agents.ts";
import { messages } from "./messages.ts";

/** An `agent` call's step: its prompt, its run, its conversation. */
export function AgentDetail({ call, place }: ToolCardCall) {
	return <RunDetail call={call} label={messages.prompt} session={place.session} told={textArg(call, "prompt")} />;
}

/** A `send_message` call's step: its message, the run it started, the subagent's conversation. */
export function MessageDetail({ call, place }: ToolCardCall) {
	return <RunDetail call={call} label={messages.message} session={place.session} told={textArg(call, "message")} />;
}

function RunDetail(props: {
	readonly call: Call;
	readonly session: string;
	readonly label: string;
	readonly told: string | undefined;
}) {
	const { call, session, label, told } = props;
	const { id, run, outcome } = agentCall(call);
	const agent = useKnownAgent(session, id, call.id);
	const panes = usePanes();
	const going = call.status === "running";
	return (
		<>
			{told === undefined ? null : <CodeBlock code={told} keep="start" label={label} />}
			{outcome?.kind === "report" ? (
				<Part label={messages.report}>
					<div className={styles.written}>
						<AnswerMarkdown text={outcome.report} />
					</div>
				</Part>
			) : null}
			{outcome?.kind === "failure" ? <FailureLine>{outcome.reason}</FailureLine> : null}
			{outcome?.kind === "failure" && outcome.partial !== undefined ? (
				<Part label={messages.partial}>
					<div className={styles.written}>
						<AnswerMarkdown text={outcome.partial} />
					</div>
				</Part>
			) : null}
			{run === undefined ? null : <RunFacts going={going} run={run} />}
			{agent === undefined ? null : (
				<Button
					className={styles.open}
					data-subagents-open={agent.path}
					density="compact"
					hierarchy="tertiary"
					iconEnd={<OpenInFullIcon />}
					onClick={() => panes.open("subagent", agent.path)}
				>
					{messages.open}
				</Button>
			)}
		</>
	);
}

/** A run in figures, a middle dot between them: its tool calls, its time (counting while it goes on), its cost. */
function RunFacts({ run, going }: { readonly run: SubagentRun; readonly going: boolean }) {
	const { startedAt, endedAt } = run;
	return (
		<p className={styles.facts}>
			<span>{messages.toolCalls(run.toolCalls)}</span>
			{going ? (
				<Elapsed from={startedAt} />
			) : endedAt === undefined ? null : (
				<span>{messages.elapsed(Math.max(0, Math.round((endedAt - startedAt) / 1000)))}</span>
			)}
			{run.cost > 0 ? <span>{messages.cost(run.cost)}</span> : null}
		</p>
	);
}

/** The way to the conversation of the subagent a script's call ran, at the end of the call's line. */
export function OpenAgentAction({ call, place }: ToolCardCall) {
	const agent = useKnownAgent(place.session, agentCall(call).id, call.id);
	const panes = usePanes();
	if (agent === undefined) return null;
	return (
		<IconButton
			aria-label={messages.open}
			className={styles.openNested}
			data-subagents-open={agent.path}
			density="compact"
			hierarchy="tertiary"
			onClick={() => panes.open("subagent", agent.path)}
			title={messages.open}
		>
			<OpenInFullIcon />
		</IconButton>
	);
}
