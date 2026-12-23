// The `session.*` methods the host answers itself. The rest belong to features.

import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { Api, Model } from "@earendil-works/pi-ai";
import type { KeyId } from "@earendil-works/pi-tui";
import type { SessionHandlers } from "./feature.ts";
import type { Host } from "./host.ts";
import { share } from "./share.ts";
import { findBlob } from "./snapshot.ts";
import { readModel, readScope, readSettings, readTools } from "./state.ts";

type FeatureMethod =
	| "session.setServiceTier"
	| "session.kernelInput"
	| "session.kernelResize"
	| "session.kernelReset"
	| "session.cancelTask"
	| "session.stopSubagent"
	| "session.sideHandoff"
	| "session.sideReset"
	| "session.closeCanvas";

/** The handlers of the methods that need no feature. */
export function ownMethods(host: Host): Omit<SessionHandlers, FeatureMethod> {
	const findModel = (provider: string, id: string): Model<Api> => {
		const model = host.session.modelRuntime.getModel(provider, id);
		if (!model) throw new Error(`There is no model ${provider}/${id}.`);
		return model;
	};

	return {
		"session.snapshot": ({ conversation = "main" }) =>
			conversation === "main" ? host.snapshot() : host.conversation(conversation).snapshot(),

		"session.prompt": ({ conversation = "main", text, images = [], behavior = "steer" }) => {
			if (conversation !== "main") {
				const source = host.conversation(conversation);
				if (!source.prompt) throw new Error("Not available.");
				return source.prompt(text, images);
			}
			const session = host.session;
			const pictures = images.map((image) => ({ type: "image" as const, ...image }));
			// pi takes no prompt while it compacts or summarizes a branch, only the commands of extensions.
			const command = text.startsWith("/") && session.extensionRunner.getCommand(text.slice(1).split(/\s/)[0]);
			if (session.isCompacting && !command) {
				host.hold({ text, images: pictures, behavior });
				return { disposition: "queued" };
			}
			// Answered as soon as pi takes the message; the run it may start is told by events.
			return new Promise((resolve, reject) => {
				let taken = false;
				session
					.prompt(text, {
						images: pictures,
						streamingBehavior: behavior,
						source: "interactive",
						preflightResult: (disposition) => {
							taken = true;
							resolve({ disposition });
						},
					})
					.catch((error) => {
						if (!taken) reject(error);
					});
			});
		},

		"session.abort": async ({ conversation = "main" }) => {
			if (conversation === "main") return host.stop();
			await host.conversation(conversation).abort?.();
			return { steering: [], followUp: [] };
		},

		"session.clearQueue": () => host.takeQueue(),

		"session.bash": async ({ command, excludeFromContext }) => {
			const session = host.session;
			if (session.isBashRunning) throw new Error("A command is already running.");
			// Extensions get to run the command themselves, or to say how it runs.
			const hook = await session.extensionRunner.emitUserBash({
				type: "user_bash",
				command,
				excludeFromContext,
				cwd: session.sessionManager.getCwd(),
			});
			if (hook?.result) {
				session.recordBashResult(command, hook.result, { excludeFromContext });
				return { exitCode: hook.result.exitCode, cancelled: hook.result.cancelled };
			}
			host.setActivity({ bash: true });
			try {
				const options = { excludeFromContext, operations: hook?.operations };
				const { exitCode, cancelled } = await session.executeBash(command, undefined, options);
				return { exitCode, cancelled };
			} finally {
				host.setActivity({ bash: false });
			}
		},

		"session.abortBash": () => {
			host.session.abortBash();
			return null;
		},

		"session.compact": async ({ instructions }) => {
			await host.session.compact(instructions);
			return null;
		},

		"session.abortWork": ({ what }) => {
			switch (what) {
				case "compaction":
					host.session.abortCompaction();
					break;
				case "branchSummary":
					host.session.abortBranchSummary();
					break;
				case "retry":
					host.session.abortRetry();
					break;
			}
			return null;
		},

		"session.setModel": async ({ provider, id, persist }) => {
			await host.session.setModel(findModel(provider, id), { persist });
			host.patchState(readModel(host.session));
			if (persist) host.settingsChanged();
			return null;
		},

		"session.cycleModel": async ({ direction }) => {
			await host.session.cycleModel(direction);
			host.patchState(readModel(host.session));
			return null;
		},

		"session.setThinkingLevel": ({ level, persist }) => {
			host.session.setThinkingLevel(level, { persist });
			host.patchState(readModel(host.session));
			if (persist) host.settingsChanged();
			return null;
		},

		"session.setScopedModels": ({ models }) => {
			host.session.setScopedModels(models.map(({ provider, id }) => ({ model: findModel(provider, id) })));
			host.patchState({ scopedModels: readScope(host.session) });
			return null;
		},

		"session.setName": ({ name }) => {
			if (!name.trim()) throw new Error("A session's name cannot be empty.");
			host.session.setSessionName(name.trim());
			return null;
		},

		"session.setQueueModes": ({ steering, followUp }) => {
			if (steering) host.session.setSteeringMode(steering);
			if (followUp) host.session.setFollowUpMode(followUp);
			host.patchState(readSettings(host.session));
			host.settingsChanged();
			return null;
		},

		"session.setAuto": ({ compaction, retry }) => {
			if (compaction !== undefined) host.session.setAutoCompactionEnabled(compaction);
			if (retry !== undefined) host.session.setAutoRetryEnabled(retry);
			host.patchState(readSettings(host.session));
			host.settingsChanged();
			return null;
		},

		"session.setActiveTools": ({ names }) => {
			host.session.setActiveToolsByName(names);
			host.patchState({ tools: readTools(host.session) });
			return null;
		},

		"session.navigate": async ({ entryId, summarize, instructions, label }) => {
			const session = host.session;
			// pi refuses to move during a run. As in its tree view, the run is stopped and what was queued goes back.
			if (session.isStreaming) host.restore(await host.stop());
			host.setActivity({ summarizingBranch: summarize });
			try {
				const options = { summarize, customInstructions: instructions, label };
				const { cancelled, editorText } = await session.navigateTree(entryId, options);
				if (!cancelled) host.pushSnapshot();
				return { cancelled, editorText };
			} finally {
				host.setActivity({ summarizingBranch: false });
				await host.release(false);
			}
		},

		"session.setLabel": ({ entryId, label }) => {
			host.session.sessionManager.appendLabelChange(entryId, label);
			return null;
		},

		"session.forkPoints": () => host.session.getUserMessagesForForking(),

		"session.fork": async ({ entryId, position }) => {
			const { cancelled, selectedText } = await host.runtime.fork(entryId, { position });
			return { cancelled, session: cancelled ? undefined : host.session.sessionId, editorText: selectedText };
		},

		"session.export": async ({ format, path }) => {
			// pi does not make the folder a path names.
			if (path) await mkdir(dirname(resolve(path)), { recursive: true });
			const session = host.session;
			return { path: format === "html" ? await session.exportToHtml(path) : session.exportToJsonl(path) };
		},

		"session.share": async () => ({ url: await share(host.session) }),

		"session.lastAnswer": () => ({ text: host.session.getLastAssistantText() }),

		"session.systemPrompt": () => ({ text: host.session.systemPrompt }),

		"session.reload": async () => {
			await host.reload();
			return null;
		},

		"session.completeCommand": async ({ command, prefix }) => {
			const items = await host.session.extensionRunner.getCommand(command)?.getArgumentCompletions?.(prefix);
			return (items ?? []).map(({ value, label, description }) => ({ value, label, description }));
		},

		"session.uiRespond": ({ id, response }) => {
			host.respond(id, response);
			return null;
		},

		"session.shortcut": async ({ key, draft }) => {
			const runner = host.session.extensionRunner;
			const shortcut = runner.getShortcuts({}).get(key.toLowerCase() as KeyId);
			if (!shortcut) return { handled: false };
			if (draft !== undefined) host.ui.setDraft(draft);
			await shortcut.handler(runner.createContext());
			return { handled: true };
		},

		"session.blob": ({ blob }) => findBlob(host.session.sessionManager.getEntries(), blob),
	};
}
