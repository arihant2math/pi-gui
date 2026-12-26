// The `session.*` methods the host answers itself. The rest belong to features.

import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import type { KeyId } from "@earendil-works/pi-tui";
import type { ConversationId } from "../protocol/session.ts";
import { writeDebugLog } from "./debug-log.ts";
import type { ConversationSource, SessionHandlers } from "./feature.ts";
import { findModel } from "./find-model.ts";
import type { Host } from "./host.ts";
import { REVIEW_TYPE, reviewText } from "./review.ts";
import { appendSettled } from "./settled.ts";
import { share } from "./share.ts";
import { findBlob } from "./snapshot.ts";
import { readModel, readScope, readTools, shortcutsOf } from "./state.ts";

type FeatureMethod =
	| "session.setServiceTier"
	| "session.mcpAct"
	| "session.kernelReplay"
	| "session.kernelInput"
	| "session.kernelResize"
	| "session.kernelReset"
	| "session.cancelTask"
	| "session.sideHandoff"
	| "session.sideReset"
	| "session.closeCanvas"
	| "session.canvasEvent"
	| "session.canvasImage"
	| "session.guiState";

/** The handlers of the methods that need no feature. */
export function ownMethods(host: Host): Omit<SessionHandlers, FeatureMethod> {
	/** A conversation beside the main one, which has to supply `member`. */
	const beside = <K extends keyof ConversationSource>(id: ConversationId, member: K) => {
		const source = host.conversation(id);
		if (!source[member]) throw new Error("Not available.");
		return source as ConversationSource & Required<Pick<ConversationSource, K>>;
	};

	return {
		"session.snapshot": ({ conversation = "main" }) =>
			conversation === "main" ? host.snapshot() : host.conversation(conversation).snapshot(),

		"session.prompt": ({ conversation = "main", text, images = [], behavior = "steer" }) => {
			if (conversation !== "main") return beside(conversation, "prompt").prompt(text, images);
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

		"session.sendReview": ({ review }) => {
			if (review.comments.length === 0) throw new Error("There are no comments to send.");
			const session = host.session;
			// pi starts no run while it compacts or summarizes a branch.
			if (session.isCompacting) throw new Error("Wait for the compaction or the branch summary to end.");
			const message = { customType: REVIEW_TYPE, content: reviewText(review), display: true, details: review };
			// Answered as soon as pi has the message; the run it starts is told by events, and so is how it ends.
			session
				.sendCustomMessage(message, { triggerTurn: true, deliverAs: "followUp" })
				.catch((error: unknown) => host.notify(error instanceof Error ? error.message : String(error), "error"));
			return null;
		},

		"session.abort": async ({ conversation = "main" }) => {
			if (conversation === "main") return host.stop();
			await host.conversation(conversation).abort?.();
			return { steering: [], followUp: [] };
		},

		"session.clearQueue": ({ conversation = "main" }) =>
			conversation === "main" ? host.takeQueue() : beside(conversation, "clearQueue").clearQueue(),

		"session.removeQueued": async ({ conversation = "main", kind, index, text }) => {
			if (conversation !== "main") {
				return { text: await beside(conversation, "removeQueued").removeQueued(kind, index, text) };
			}
			host.removeQueued(kind, index, text);
			return { text };
		},

		"session.bash": async ({ conversation = "main", command, excludeFromContext }) => {
			if (conversation !== "main") return beside(conversation, "bash").bash(command, excludeFromContext);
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
			const running = host.startBash(command);
			try {
				const options = { excludeFromContext, operations: hook?.operations };
				const { exitCode, cancelled } = await session.executeBash(command, undefined, options);
				return { exitCode, cancelled };
			} catch (error) {
				host.dropBash(running);
				throw error;
			} finally {
				host.setActivity({ bash: undefined });
			}
		},

		"session.abortBash": ({ conversation = "main" }) => {
			if (conversation === "main") host.session.abortBash();
			else beside(conversation, "abortBash").abortBash();
			return null;
		},

		"session.compact": async ({ instructions }) => {
			// pi says how a compaction ended in `compaction_end`, a failure and a cancel too: the page reads it there.
			await host.session.compact(instructions).catch(() => {});
			return null;
		},

		"session.abortWork": ({ conversation = "main", what }) => {
			if (conversation !== "main") {
				beside(conversation, "abortWork").abortWork(what);
				return null;
			}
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

		"session.setModel": async ({ conversation = "main", provider, id, persist }) => {
			if (conversation !== "main") await beside(conversation, "setModel").setModel(provider, id, persist);
			else {
				const session = host.session;
				await session.setModel(await findModel(session, provider, id), { persist });
				// pi adds a model saved as the default to the models cycling goes through, when those are chosen.
				host.patchState({ ...readModel(host.session), scopedModels: readScope(host.session) });
			}
			if (persist) host.announce("settings");
			return null;
		},

		"session.cycleModel": async ({ conversation = "main", direction }) => {
			if (conversation !== "main") return beside(conversation, "cycleModel").cycleModel(direction);
			const cycled = await host.session.cycleModel(direction);
			host.patchState(readModel(host.session));
			return { changed: cycled !== undefined, scoped: cycled?.isScoped ?? host.session.scopedModels.length > 0 };
		},

		"session.setThinkingLevel": async ({ conversation = "main", level, persist }) => {
			if (conversation !== "main") await beside(conversation, "setThinkingLevel").setThinkingLevel(level, persist);
			else {
				host.session.setThinkingLevel(level, { persist });
				host.patchState(readModel(host.session));
			}
			if (persist) host.announce("settings");
			return null;
		},

		"session.setScopedModels": async ({ models }) => {
			const session = host.session;
			// A model that stays keeps the thinking level pinned for it (`enabledModels` may pin one).
			const kept = session.scopedModels;
			const scoped: Parameters<typeof session.setScopedModels>[0] = [];
			for (const { provider, id, thinkingLevel } of models) {
				const same = kept.find(({ model }) => model.provider === provider && model.id === id);
				scoped.push(same ?? { model: await findModel(session, provider, id), thinkingLevel });
			}
			session.setScopedModels(scoped);
			host.patchState({ scopedModels: readScope(session) });
			return null;
		},

		"session.setName": ({ name }) => {
			if (!name.trim()) throw new Error("A session's name can't be empty.");
			host.session.setSessionName(name.trim());
			return null;
		},

		"session.setSettled": ({ settled }) => {
			appendSettled(host.session.sessionManager, settled);
			return null;
		},

		"session.setActiveTools": ({ names }) => {
			host.session.setActiveToolsByName(names);
			host.patchState({ tools: readTools(host.session) });
			return null;
		},

		"session.navigate": async ({ entryId, summarize, instructions, label }) => {
			const session = host.session;
			// Refused before anything is touched: the summary being written keeps its mark on the page.
			if (session.isCompacting) throw new Error("Wait for the compaction or the branch summary to end.");
			// pi refuses to move during a run. As in its tree view, the run is stopped and what was queued goes back. A page
			// stops the run it knows of before it asks: this is for one that began since.
			if (session.isStreaming) host.restore(await host.stop());
			host.setActivity({ summarizingBranch: summarize });
			try {
				const options = { summarize, customInstructions: instructions, label };
				const { cancelled, aborted = false, editorText } = await session.navigateTree(entryId, options);
				if (!cancelled) host.pushSnapshot();
				return { cancelled, aborted, editorText };
			} finally {
				host.setActivity({ summarizingBranch: false });
				await host.release(false);
			}
		},

		"session.setLabel": ({ entryId, label }) => {
			host.session.sessionManager.appendLabelChange(entryId, label);
			return null;
		},

		"session.fork": async ({ entryId, position }) => {
			// pi's own fork replaces the session it runs, which stops its work and drops its queue. This one goes on: the
			// new session gets a host of its own, from the server.
			const { sessionManager, extensionRunner } = host.session;
			const entry = sessionManager.getEntry(entryId);
			const message = host.session.getUserMessagesForForking().find((each) => each.entryId === entryId);
			const before = position === "before";
			if (!entry || (before && !message)) throw new Error("There is no such message to fork from.");
			const { file } = host;
			if (!file) throw new Error("This session has not been saved yet. Send a message before forking it.");
			const asked = await extensionRunner.emit({ type: "session_before_fork", entryId, position });
			if (asked?.cancel) return { cancelled: true, session: undefined, editorText: undefined };
			return {
				cancelled: false,
				session: undefined,
				editorText: before ? message?.text : undefined,
				start: { kind: "fork", file, cwd: host.runtime.cwd, leafId: before ? entry.parentId : entryId },
			};
		},

		"session.export": async ({ format, path }) => {
			const session = host.session;
			// pi counts a path from the folder the process stands in, the session's, and does not make the folder it names.
			const target = path === undefined ? undefined : resolve(path.replace(/^~(?=\/|$)/, homedir()));
			if (target) await mkdir(dirname(target), { recursive: true });
			const written = format === "html" ? await session.exportToHtml(target) : session.exportToJsonl(target);
			return { path: resolve(written) };
		},

		"session.share": async () => ({ url: await share(host.session) }),

		"session.systemPrompt": () => ({ text: host.session.systemPrompt }),

		"session.reload": async () => {
			// pi's own `/reload` refuses these two, in these words.
			if (host.session.isStreaming) throw new Error("Wait for the current response to finish before reloading.");
			if (host.session.isCompacting) throw new Error("Wait for compaction to finish before reloading.");
			await host.reload();
			return null;
		},

		"session.debugLog": () => ({ path: writeDebugLog(host.session) }),

		"session.cacheWarming": () => ({
			mode: host.session.settingsManager.getCacheWarmingMode(),
			status: host.session.cacheWarmingStatus,
		}),

		"session.completeCommand": async ({ command, prefix }) => {
			const items = await host.session.extensionRunner.getCommand(command)?.getArgumentCompletions?.(prefix);
			return (items ?? []).map(({ value, label, description }) => ({ value, label, description }));
		},

		"session.uiRespond": ({ id, response }) => {
			host.respond(id, response);
			return null;
		},

		"session.shortcut": async ({ key, draft }) => {
			const shortcut = shortcutsOf(host.session).get(key.toLowerCase() as KeyId);
			if (!shortcut) return { handled: false };
			if (draft !== undefined) host.ui.setDraft(draft);
			await shortcut.handler(host.session.extensionRunner.createContext());
			return { handled: true };
		},

		"session.blob": ({ blob }) => {
			// A subagent's blob comes after its path (`toAgentEntry`).
			const slash = blob.lastIndexOf("/");
			if (slash === -1) return findBlob(host.session.sessionManager.getEntries(), blob);
			return beside(`agent:${blob.slice(0, slash)}`, "blob").blob(blob.slice(slash + 1));
		},
	};
}
