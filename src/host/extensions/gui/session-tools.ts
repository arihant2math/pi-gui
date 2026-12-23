// The session tools: facts about the session a script may want, and its name.

import { Type } from "typebox";
import type { HostContext } from "../../feature.ts";
import { type Tool, tool } from "./tool.ts";

/** The session tools of a host. */
export function sessionTools(host: HostContext): Tool[] {
	return [
		tool({
			name: "session_info",
			description:
				"Facts about this session: { id, name?, cwd, file?, model? }. `name` is what the window's list shows once the session has one, `cwd` the folder it works in, `file` its session file once written, `model` the model in use as { provider, id, name }.",
			input: Type.Object({}),
			output: Type.Object({
				id: Type.String(),
				name: Type.Optional(Type.String()),
				cwd: Type.String(),
				file: Type.Optional(Type.String()),
				model: Type.Optional(Type.Object({ provider: Type.String(), id: Type.String(), name: Type.String() })),
			}),
			readOnly: true,
			run: () => {
				const { session, state } = host;
				const { name, model } = state;
				const file = session.sessionFile;
				return {
					id: session.sessionId,
					...(name === undefined ? {} : { name }),
					cwd: host.runtime.cwd,
					...(file === undefined ? {} : { file }),
					...(model === undefined ? {} : { model: { provider: model.provider, id: model.id, name: model.name } }),
				};
			},
		}),
		tool({
			name: "session_set_name",
			description:
				"Name this session, as the window's list of sessions shows it. Use it when the person asks for a name, or to give the session a few words that say what it is for. Answers { name }.",
			input: Type.Object({ name: Type.String({ minLength: 1, description: "A few words." }) }),
			output: Type.Object({ name: Type.String() }),
			run: ({ name }) => {
				if (!name.trim()) throw new Error("A session's name cannot be empty.");
				host.session.setSessionName(name.trim());
				return { name: name.trim() };
			},
		}),
	];
}
