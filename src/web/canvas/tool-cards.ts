// The cards of the `pi-gui` server's tools: their words on a run's line and in the Steps pane ("Showed Plan", "Asked
// 2 questions"). Scripts reach these tools, so they are one family: a script that calls only them reads as its newest
// call does. Their steps show the fallback's detail: the arguments and the result; the canvases a turn showed stand
// under its answer (`shown-canvases.tsx`).

import type { Call } from "../conversation/model/rows.ts";
import { numberArg, stringArg } from "../conversation/tools/call-text.ts";
import { defineToolCard, type Label, type LabelKind, type ToolCard } from "../conversation/tools/card.ts";
import { shownPath } from "../conversation/tools/paths.ts";
import { messages } from "./messages.ts";
import { ShownCanvases } from "./shown-canvases.tsx";

/** A tool's card from its two verbs, what a call acts on, and its calls' part of a run's summary. */
function card(
	tool: string,
	kind: LabelKind,
	going: string,
	done: string,
	object: (call: Call, cwd: string) => string,
	summary: NonNullable<ToolCard["summary"]>,
	result?: ToolCard["result"],
) {
	const label =
		(verb: string) =>
		(call: Call, place: { cwd: string }): Label => ({
			kind,
			verb,
			object: object(call, place.cwd),
		});
	defineToolCard(`mcp__pi_gui__${tool}`, {
		describe: label(done),
		running: label(going),
		summary,
		family: "pi-gui",
		result,
	});
}

const canvas = (call: Call) => stringArg(call, "title") ?? stringArg(call, "id") ?? messages.aCanvas;

card("canvas_show", "file", messages.showing, messages.showed, canvas, messages.showedCanvases, ShownCanvases);
card("canvas_update", "edit", messages.updating, messages.updated, canvas, messages.updatedCanvases, ShownCanvases);
card("canvas_close", "file", messages.removing, messages.removedCanvas, canvas, messages.removedCanvases);
card("canvas_list", "read", messages.listed, messages.listed, () => messages.canvases, messages.listedCanvases);
card("canvas_read", "read", messages.read, messages.read, canvas, messages.readCanvases);
card("canvas_wait", "tool", messages.waiting, messages.waited, () => messages.forCanvas, messages.waitedForCanvas);
card(
	"ask",
	"tool",
	messages.asking,
	messages.asked,
	(call) => messages.questions(Array.isArray(call.args.questions) ? call.args.questions.length : 1),
	messages.askedQuestions,
);
card(
	"notify",
	"tool",
	messages.notified,
	messages.notified,
	(call) => stringArg(call, "title") ?? "",
	messages.sentNotifications,
);
card(
	"open",
	"file",
	messages.opening,
	messages.opened,
	(call, cwd) => {
		const file = stringArg(call, "file");
		if (file !== undefined) return shownPath(file, cwd);
		return stringArg(call, "url") ?? messages.thePane(stringArg(call, "pane") ?? "");
	},
	messages.openedThings,
);
card("gui_state", "read", messages.read, messages.read, () => messages.theWindow, messages.readWindow);
card("session_info", "read", messages.read, messages.read, () => messages.sessionFacts, messages.readSession);
card("session_set_name", "edit", messages.named, messages.named, () => messages.theSession, messages.namedSession);

const terminal = (call: Call) => {
	const number = numberArg(call, "terminal");
	return number === undefined ? messages.aTerminal : messages.terminal(number);
};

card("terminal_list", "read", messages.listed, messages.listed, () => messages.terminals, messages.listedTerminals);
card("terminal_open", "command", messages.opening, messages.opened, () => messages.aTerminal, messages.openedTerminals);
card("terminal_read", "read", messages.read, messages.read, terminal, messages.readTerminals);
card(
	"terminal_write",
	"command",
	messages.typing,
	messages.typed,
	(call) => messages.into(terminal(call)),
	messages.typedIntoTerminals,
);
