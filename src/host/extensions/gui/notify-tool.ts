// The notify tool: a word to the person while they look elsewhere.

import { Type } from "typebox";
import type { HostContext } from "../../feature.ts";
import { type Tool, tool } from "./tool.ts";

/** The notify tool: the page shows the notification, or nothing while the person looks at this session. */
export function notifyTool(host: HostContext): Tool {
	return tool({
		name: "notify",
		description:
			"Tell the person something while they may be looking elsewhere: a system notification with a title and a body; pressing it brings them to this session. Use it when long work is done or you need them back, not for what your answer says anyway. Nothing shows while they are looking at this session. It doesn't wait and can't tell whether they saw it. Answers {}.",
		input: Type.Object({
			title: Type.String({ description: "A few words: what happened." }),
			body: Type.Optional(Type.String({ description: "A sentence more." })),
		}),
		output: Type.Object({}),
		run: ({ title, body }) => {
			host.emit({ type: "notification", title, body });
			return {};
		},
	});
}
