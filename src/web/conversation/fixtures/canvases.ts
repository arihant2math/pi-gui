// Turns whose scripts called only the window's tools: one showed two canvases, one asked a question and waited for a
// canvas, and one mixed them with a command. The first two read as their calls do, and the canvases stand under the
// answers of the turns that showed them.

import type { ToolCall } from "@earendil-works/pi-ai";
import type { Canvas } from "../../../protocol/session.ts";
import { assistant, callId, clock, entries, snapshot, system, text, toolCall, toolResult, user } from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock();

function script(seed: string, code: string) {
	return toolCall(callId(`canvases ${seed}`), "codemode", { code });
}

type Nested = { name: string; arguments: ToolCall["arguments"]; status?: "ok" | "error"; durationMs?: number };

function nested(call: { id: string }, calls: Nested[]) {
	return {
		nestedCalls: {
			complete: true,
			calls: calls.map(({ status = "ok", durationMs = 12, ...made }, index) => ({
				id: `${call.id}/${index + 1}`,
				status,
				durationMs,
				...made,
			})),
		},
	};
}

const plan = script(
	"plan",
	'await tools.mcp__pi_gui__canvas_show({ id: "plan", title: "Release plan", kind: "markdown", content: plan });\nawait tools.mcp__pi_gui__canvas_show({ title: "Checklist", kind: "html", content: page });',
);
const ask = script(
	"ask",
	'const answer = await tools.mcp__pi_gui__ask({ questions: [{ id: "day", kind: "choice", question: "Which day?", options }] });\nreturn await tools.mcp__pi_gui__canvas_wait({ id: "checklist" });',
);
const mixed = script(
	"mixed",
	'const log = await tools.bash({ command: "git log --oneline v2.3.0..HEAD" });\nawait tools.mcp__pi_gui__canvas_update({ id: "plan", content: withLog(log) });',
);

function canvas(id: string, title: string, kind: Canvas["kind"], content: string): Canvas {
	return {
		id,
		title,
		kind,
		content,
		path: undefined,
		language: undefined,
		line: undefined,
		error: undefined,
		updatedAt: 1,
	};
}

/** Scripts that showed canvases and asked the person. */
export const canvases: ConversationFixture = {
	id: "canvases",
	title: "Canvases a turn showed",
	snapshot: snapshot(
		"canvases",
		entries(
			system(t(0)),
			user(t(0), "Draft the plan for the 2.4 release and a checklist I can tick off."),
			assistant(t(1), [plan]),
			toolResult(t(2), plan, "[codemode] ok in 41ms\n", {
				durationMs: 41,
				...nested(plan, [
					{
						name: "mcp__pi_gui__canvas_show",
						arguments: { id: "plan", title: "Release plan", kind: "markdown", content: "# Release 2.4" },
					},
					{
						name: "mcp__pi_gui__canvas_show",
						arguments: { title: "Checklist", kind: "html", content: "<form></form>" },
					},
				]),
			}),
			assistant(t(1), [text("The plan and the checklist are in two canvases beside this conversation.")]),
			user(t(40), "Ask me which day, then wait until I've ticked the list."),
			assistant(t(1), [ask]),
			toolResult(t(95), ask, '[codemode] ok in 94s\n{ "status": "received" }\n', {
				durationMs: 94_210,
				...nested(ask, [
					{ name: "mcp__pi_gui__ask", arguments: { questions: [{ id: "day" }] }, durationMs: 31_400 },
					{ name: "mcp__pi_gui__canvas_wait", arguments: { id: "checklist" }, durationMs: 62_800 },
				]),
			}),
			assistant(t(1), [text("Thursday it is, and everything on the list is ticked.")]),
			user(t(20), "Add what changed since 2.3 to the plan."),
			assistant(t(1), [mixed]),
			toolResult(t(2), mixed, "[codemode] ok in 96ms\n", {
				durationMs: 96,
				...nested(mixed, [
					{ name: "bash", arguments: { command: "git log --oneline v2.3.0..HEAD" }, durationMs: 38 },
					{ name: "mcp__pi_gui__canvas_update", arguments: { id: "plan", content: "# Release 2.4" } },
				]),
			}),
			assistant(t(1), [text("The plan now lists the 14 commits since 2.3.")]),
		),
		{
			canvases: [
				canvas("plan", "Release plan", "markdown", "# Release 2.4"),
				canvas("7c1e09ab", "Checklist", "html", "<form></form>"),
			],
		},
	),
};
