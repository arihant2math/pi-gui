// The open tool: a file in a canvas, an address in a new tab, or one of the session's panes.

import { createHash } from "node:crypto";
import { basename } from "node:path";
import { Type } from "typebox";
import type { HostContext } from "../../feature.ts";
import { type Canvases, imageType } from "./canvases.ts";
import { oneOf, type Tool, tool } from "./tool.ts";

/** The session's panes by the kinds the page registers them under. */
const PANES = ["steps", "tree", "kernel", "terminal", "canvas", "subagent", "side", "info", "changes"] as const;

/** The open tool over a session's canvases. */
export function openTool(host: HostContext, canvases: Canvases): Tool {
	return tool({
		name: "open",
		description:
			'Open something for the person, without taking the keyboard from them. Give exactly one of `file`, `url` and `pane`. `file`: a file in a canvas, as code with `line` marked and in view, or as a picture when it is one; opening the same file again reuses its canvas. `url`: an http or https address in a new browser tab. `pane`: one of the session\'s panes; `target` says which where a pane shows one of several (a canvas id, a subagent id). Answers { opened: "file" | "url" | "pane", canvas? }, `canvas` being the id of a file\'s canvas.',
		input: Type.Object({
			file: Type.Optional(Type.String({ description: "A path, absolute or from the session's folder." })),
			line: Type.Optional(Type.Integer({ minimum: 1, description: "file: the line to mark and bring into view." })),
			url: Type.Optional(Type.String({ description: "An http or https address." })),
			pane: Type.Optional(oneOf(PANES)),
			target: Type.Optional(Type.String({ description: "pane: which one, where the pane shows one of several." })),
		}),
		output: Type.Object({ opened: oneOf(["file", "url", "pane"]), canvas: Type.Optional(Type.String()) }),
		run: ({ file, line, url, pane, target }) => {
			if ([file, url, pane].filter((each) => each !== undefined).length !== 1)
				throw new Error("Give exactly one of `file`, `url` and `pane`.");
			if (file !== undefined) {
				const path = canvases.resolve(file);
				// One canvas per file, so a file opened twice is one tab.
				const id = `file-${createHash("sha256").update(path).digest("hex").slice(0, 8)}`;
				const kind = imageType(path) === undefined ? "code" : "image";
				canvases.put({
					id,
					title: basename(path),
					kind,
					path,
					line: kind === "code" ? line : undefined,
					updatedAt: Date.now(),
				});
				host.emit({ type: "open", target: { kind: "pane", pane: "canvas", target: id } });
				return { opened: "file" as const, canvas: id };
			}
			if (url !== undefined) {
				if (!URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol))
					throw new Error("Only http and https addresses can be opened.");
				host.emit({ type: "open", target: { kind: "url", url } });
				return { opened: "url" as const };
			}
			host.emit({ type: "open", target: { kind: "pane", pane: pane as string, target } });
			return { opened: "pane" as const };
		},
	});
}
