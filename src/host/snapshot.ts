// Session entries in wire form, and the read-only snapshot of a session file no host has opened.
//
// The wire carries pi's entries as they are, except that image data stays behind: each image becomes a `WireImage`
// naming a blob, `<entry id>-<n>` for the n-th image of that entry, which `findBlob` resolves again. In a subagent's
// conversation the agent's path comes first, `<path>/<entry id>-<n>`, since the blob is asked of the session.

import { readFile } from "node:fs/promises";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import {
	type FileEntry,
	migrateSessionEntries,
	parseSessionEntries,
	type SessionEntry,
	type SessionHeader,
	SessionManager,
	type SessionStats,
} from "@earendil-works/pi-coding-agent";
import type { ModelRef, SessionSnapshot, SessionState, WireImage } from "../protocol/session.ts";

interface Image {
	type: "image";
	mimeType: string;
	data: string;
}

function isImage(value: object): value is Image {
	const image = value as Partial<Image>;
	return image.type === "image" && typeof image.data === "string" && typeof image.mimeType === "string";
}

/** A copy of `value` with every image replaced by what `replace` answers; parts without images are shared. */
function mapImages<T>(value: T, replace: (image: Image) => unknown): T {
	if (typeof value !== "object" || value === null) return value;
	if (isImage(value)) return replace(value) as T;
	if (Array.isArray(value)) {
		const mapped = value.map((item) => mapImages(item, replace));
		return mapped.some((item, i) => item !== value[i]) ? (mapped as T) : value;
	}
	let copy: Record<string, unknown> | undefined;
	for (const [key, item] of Object.entries(value)) {
		const mapped = mapImages(item, replace);
		if (mapped !== item) copy = { ...(copy ?? value), [key]: mapped };
	}
	return (copy as T | undefined) ?? value;
}

/** An entry as the wire carries it: its images replaced by references to blobs. */
export function toWireEntry(entry: SessionEntry): SessionEntry {
	let n = 0;
	return mapImages(
		entry,
		(image): WireImage => ({ type: "image", mimeType: image.mimeType, data: "", blob: `${entry.id}-${n++}` }),
	);
}

/** A wire entry as a subagent's conversation carries it: each blob after the agent's `path`, where `session.blob` finds it. */
export function toAgentEntry(entry: SessionEntry, path: string): SessionEntry {
	return mapImages(entry, (image) => {
		const { blob } = image as Partial<WireImage>;
		// Whoever passed the entry on may have named the blob after a path of its own.
		return blob === undefined ? image : { ...image, blob: `${path}/${blob.slice(blob.lastIndexOf("/") + 1)}` };
	});
}

/** The image a blob names, looked up among `entries`. */
export function findBlob(entries: readonly SessionEntry[], blob: string): { mimeType: string; data: string } {
	const dash = blob.lastIndexOf("-");
	const entry = entries.find((entry) => entry.id === blob.slice(0, dash));
	const wanted = Number(blob.slice(dash + 1));
	let found: Image | undefined;
	let n = 0;
	if (entry) {
		mapImages(entry, (image) => {
			if (n++ === wanted) found = image;
			return image;
		});
	}
	if (!found) throw new Error("That image is not in this session.");
	return { mimeType: found.mimeType, data: found.data };
}

/** A model of which a session file records only the two names. */
function bareModel(provider: string, id: string): ModelRef {
	return { provider, id, name: id, reasoning: false, images: false, contextWindow: 0 };
}

/** What pi's `getSessionStats` counts, for entries no session holds. */
function statsOf(entries: readonly SessionEntry[], sessionId: string, sessionFile: string | undefined): SessionStats {
	const stats: SessionStats = {
		sessionFile,
		sessionId,
		userMessages: 0,
		assistantMessages: 0,
		toolCalls: 0,
		toolResults: 0,
		totalMessages: 0,
		tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		cost: 0,
	};
	const add = (usage: {
		input: number;
		output: number;
		cacheRead: number;
		cacheWrite: number;
		cost: { total: number };
	}) => {
		stats.tokens.input += usage.input;
		stats.tokens.output += usage.output;
		stats.tokens.cacheRead += usage.cacheRead;
		stats.tokens.cacheWrite += usage.cacheWrite;
		stats.cost += usage.cost.total;
	};
	for (const entry of entries) {
		if ((entry.type === "usage" || entry.type === "branch_summary" || entry.type === "compaction") && entry.usage) {
			add(entry.usage);
		}
		if (entry.type !== "message") continue;
		stats.totalMessages++;
		const message = entry.message;
		if (message.role === "user") stats.userMessages++;
		else if (message.role === "toolResult") {
			stats.toolResults++;
			if (message.usage) add(message.usage);
		} else if (message.role === "assistant") {
			stats.assistantMessages++;
			stats.toolCalls += message.content.filter((part) => part.type === "toolCall").length;
			add(message.usage);
		}
	}
	const { input, output, cacheRead, cacheWrite } = stats.tokens;
	stats.tokens.total = input + output + cacheRead + cacheWrite;
	return stats;
}

/** The state of a conversation nothing is known about yet. */
export function emptyState(): SessionState {
	return {
		name: undefined,
		model: undefined,
		routedModel: undefined,
		thinkingLevel: "off",
		thinkingLevels: [],
		scopedModels: [],
		activity: { running: false, compacting: undefined, summarizingBranch: false, retry: undefined, bash: false },
		queue: { steering: [], followUp: [] },
		steeringMode: "one-at-a-time",
		followUpMode: "one-at-a-time",
		autoCompaction: true,
		autoRetry: true,
		stats: statsOf([], "", undefined),
		gitBranch: undefined,
		tools: [],
		commands: [],
		shortcuts: [],
		ui: {
			statuses: {},
			widgets: [],
			title: undefined,
			workingMessage: undefined,
			workingVisible: true,
			hiddenThinkingLabel: undefined,
		},
		serviceTier: { options: [], selected: "", served: undefined },
		speed: { live: undefined, last: undefined },
		kernel: { running: false, tasks: [] },
		subagents: [],
		side: { mode: "contextual", exchanges: 0, busy: false },
		canvases: [],
		diagnostics: [],
		projectTrusted: false,
		mcp: { servers: [], userFile: "", projectFile: undefined, errors: [] },
	};
}

async function readEntries(file: string): Promise<{ header: SessionHeader; manager: SessionManager }> {
	const entries: FileEntry[] = parseSessionEntries(await readFile(file, "utf8"));
	const header = entries[0];
	if (header?.type !== "session") throw new Error("That file is not a pi session.");
	migrateSessionEntries(entries);
	return { header, manager: SessionManager.inMemory(header.cwd, { id: header.id }, entries) };
}

/** A read-only snapshot of a session file no host has opened: parsed with pi's parser, never rewritten. */
export async function readSnapshot(file: string): Promise<SessionSnapshot> {
	const { header, manager } = await readEntries(file);
	const entries = manager.getEntries();
	const context = manager.buildSessionContext();
	const state: SessionState = {
		...emptyState(),
		name: manager.getSessionName(),
		model: context.model ? bareModel(context.model.provider, context.model.modelId) : undefined,
		thinkingLevel: context.thinkingLevel as ThinkingLevel,
		stats: statsOf(entries, header.id, file),
	};
	return {
		sessionId: header.id,
		conversation: "main",
		file,
		cwd: header.cwd,
		header,
		entries: entries.map(toWireEntry),
		leafId: manager.getLeafId(),
		state,
		streaming: undefined,
		toolCalls: [],
		requests: [],
		seq: 0,
		live: false,
	};
}

/** The data of an image a snapshot refers to by `WireImage.blob`, read from the session file. */
export async function readBlob(file: string, blob: string): Promise<{ mimeType: string; data: string }> {
	const { manager } = await readEntries(file);
	return findBlob(manager.getEntries(), blob);
}
