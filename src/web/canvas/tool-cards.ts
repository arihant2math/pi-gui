// The cards of the `pi-gui` server's tools: their words on a run's line and in the Steps pane ("Showed Plan", "Asked
// 2 questions"). Their steps show the fallback's detail: the arguments and the result.

import type { Call } from "../conversation/model/rows.ts";
import { stringArg } from "../conversation/tools/call-text.ts";
import { defineToolCard, type Label, type LabelKind } from "../conversation/tools/card.ts";
import { shownPath } from "../conversation/tools/paths.ts";
import { messages } from "./messages.ts";

/** A tool's card from its two verbs and what a call acts on. */
function card(tool: string, kind: LabelKind, going: string, done: string, object: (call: Call, cwd: string) => string) {
	const label =
		(verb: string) =>
		(call: Call, place: { cwd: string }): Label => ({
			kind,
			verb,
			object: object(call, place.cwd),
		});
	defineToolCard(`mcp__pi_gui__${tool}`, { describe: label(done), running: label(going) });
}

const canvas = (call: Call) => stringArg(call, "title") ?? stringArg(call, "id") ?? messages.aCanvas;

card("canvas_show", "file", messages.showing, messages.showed, canvas);
card("canvas_update", "edit", messages.updating, messages.updated, canvas);
card("canvas_close", "file", messages.removing, messages.removedCanvas, canvas);
card("canvas_list", "read", messages.listed, messages.listed, () => messages.canvases);
card("canvas_read", "read", messages.read, messages.read, canvas);
card("canvas_wait", "tool", messages.waiting, messages.waited, () => messages.forCanvas);
card("ask", "tool", messages.asking, messages.asked, (call) =>
	messages.questions(Array.isArray(call.args.questions) ? call.args.questions.length : 1),
);
card("notify", "tool", messages.notified, messages.notified, (call) => stringArg(call, "title") ?? "");
card("open", "file", messages.opening, messages.opened, (call, cwd) => {
	const file = stringArg(call, "file");
	if (file !== undefined) return shownPath(file, cwd);
	return stringArg(call, "url") ?? messages.thePane(stringArg(call, "pane") ?? "");
});
card("session_info", "read", messages.read, messages.read, () => messages.sessionFacts);
card("session_set_name", "edit", messages.named, messages.named, () => messages.theSession);
