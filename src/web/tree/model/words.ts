// What a tree row says of its entry, what the search reads of it, and what Copy takes: pi's tree rows
// (`getEntryDisplayText`, `getSearchableText`, `getEntryCopyText`) in the page's words. A tool's result is its call,
// which the row draws as the transcript does. Pure.

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { ImageContent, TextContent } from "@earendil-works/pi-ai";
import type { SessionEntry } from "../../../protocol/session.ts";
import { branchSummaryText, imagesOf, saidOf, skillOf, textOf } from "../../conversation/model/content.ts";
import { plainText } from "../../conversation/model/plain-text.ts";
import type { Call } from "../../conversation/model/rows.ts";
import { REPORT_TYPE, reportWords } from "../../kernel/report-words.ts";
import { messages as modelMessages } from "../../models/messages.ts";
import { messages } from "../messages.ts";
import type { SessionTree } from "./nodes.ts";

/** What kind of thing a row is, which picks its look. */
export type EntryKind = "you" | "answer" | "call" | "command" | "extension" | "compaction" | "summary" | "state";

/** A row's words. */
export interface EntryWords {
	readonly kind: EntryKind;
	/** Quiet words before the text, where the text alone doesn't say what the entry is. */
	readonly lead: string | undefined;
	/** The entry's text on one line; a tool's name for a call. */
	readonly text: string;
	/** Words after the text, which stay whole where the text is cut short: how a background task ended. */
	readonly end: string | undefined;
	/** The text is why an answer failed. */
	readonly failed: boolean;
	/** A tool's result: its call, drawn in the transcript's words. */
	readonly call: Call | undefined;
	/** A change of model: the model, which the row names as the composer's picker does. */
	readonly model: { readonly provider: string; readonly id: string } | undefined;
}

/** As much of a text as a row can show. */
const SHOWN = 300;

function oneLine(text: string): string {
	return text
		.slice(0, SHOWN * 2)
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, SHOWN);
}

/** The agent's own words on one line: without the marks of a heading, of bold or of code, which a line can't show. */
function proseLine(text: string): string {
	return oneLine(
		text
			.slice(0, SHOWN * 2)
			.replace(/^#{1,6}\s+/gm, "")
			.replaceAll("**", "")
			.replaceAll("`", ""),
	);
}

function words(kind: EntryKind, text: string, lead?: string): EntryWords {
	return { kind, lead, text, end: undefined, failed: false, call: undefined, model: undefined };
}

/** An extension's message: its text, or for a background task's report what the transcript's marker says of it. */
function extensionWords(type: string, content: string | (TextContent | ImageContent)[], details: unknown): EntryWords {
	if (type !== REPORT_TYPE) return words("extension", oneLine(textOf(content)));
	const [what, how] = reportWords(details);
	return { ...words("extension", what), end: how };
}

/** The file lists pi ends a summary with, between tags of its own. */
const FILE_LISTS = /<(read-files|modified-files)>[\s\S]*?<\/\1>/g;

/** A branch summary's own words, without pi's lead and its file lists. */
function summaryText(summary: string): string {
	return branchSummaryText(summary).replace(FILE_LISTS, "");
}

const kept = new WeakMap<SessionEntry, EntryWords>();

/** The words of `entry`'s row. The same object for the same entry: an entry never changes, nor does the call it answers. */
export function entryWords(entry: SessionEntry, tree: SessionTree): EntryWords {
	let made = kept.get(entry);
	if (made === undefined) {
		made = wordsOf(entry, tree);
		kept.set(entry, made);
	}
	return made;
}

function wordsOf(entry: SessionEntry, tree: SessionTree): EntryWords {
	switch (entry.type) {
		case "message": {
			const message = entry.message;
			switch (message.role) {
				case "user": {
					const said = saidOf(message.content);
					const skill = skillOf(said);
					const text = oneLine(skill?.text ?? said);
					const pictures = imagesOf(message.content).length;
					return words(
						"you",
						text === "" && pictures > 0 ? messages.pictures(pictures) : text,
						skill === undefined ? undefined : messages.skill(skill.name),
					);
				}
				case "assistant": {
					const text = proseLine(textOf(message.content.filter((part) => part.type === "text")));
					if (text !== "") return words("answer", text);
					if (message.stopReason === "aborted") return words("answer", messages.stoppedAnswer);
					if (message.errorMessage) return { ...words("answer", oneLine(message.errorMessage)), failed: true };
					return words("answer", messages.noText);
				}
				case "toolResult": {
					const made = tree.calls.get(message.toolCallId);
					if (made === undefined) return words("call", message.toolName);
					const at = message.timestamp;
					const call: Call = {
						kind: "call",
						id: made.id,
						name: made.name,
						args: made.arguments,
						status: message.isError ? "failed" : "done",
						content: message.content,
						details: message.details,
						durationMs: message.durationMs,
						nested: [],
						at,
						endedAt: at,
					};
					return { ...words("call", made.name), call };
				}
				case "bashExecution":
					return words("command", oneLine(message.command));
				case "custom":
					return extensionWords(message.customType, message.content, message.details);
				case "system":
					return words("state", messages.systemPrompt);
				default:
					return words("state", messages.otherEntry);
			}
		}
		case "custom_message":
			return extensionWords(entry.customType, entry.content, entry.details);
		case "compaction":
			return words("compaction", messages.compacted(entry.tokensBefore));
		case "branch_summary":
			return words("summary", proseLine(summaryText(entry.summary)), messages.branchSummary);
		case "model_change":
			return {
				...words("state", messages.switchedTo(entry.modelId)),
				model: { provider: entry.provider, id: entry.modelId },
			};
		case "thinking_level_change":
			return words(
				"state",
				messages.thinkingLevel(modelMessages.level(entry.thinkingLevel as ThinkingLevel) ?? entry.thinkingLevel),
			);
		case "custom":
			return words("state", messages.savedState);
		case "context_edit":
			return words("state", entry.replacement === null ? messages.contextOmitted : messages.contextReplaced);
		case "label":
			return words("state", entry.label ? messages.labelSet(entry.label) : messages.labelRemoved);
		case "session_info":
			return words("state", entry.name ? messages.sessionNamed(entry.name) : messages.sessionUnnamed);
		default:
			return words("state", messages.otherEntry);
	}
}

function partsText(content: string | readonly (TextContent | ImageContent)[]): string {
	return textOf(content);
}

/** What the search reads of `entry`, in lower case: its row's words and its whole text, a call's arguments too. */
export function searchText(entry: SessionEntry, tree: SessionTree, label: string | undefined): string {
	const { lead, text, end } = entryWords(entry, tree);
	const parts = [label, lead, text, end];
	if (entry.type === "message") {
		const message = entry.message;
		if (message.role === "toolResult") {
			const made = tree.calls.get(message.toolCallId);
			for (const value of Object.values(made?.arguments ?? {})) if (typeof value === "string") parts.push(value);
			parts.push(plainText(partsText(message.content)));
		} else if (message.role === "user" || message.role === "custom") parts.push(partsText(message.content));
		else if (message.role === "assistant") parts.push(textOf(message.content.filter((part) => part.type === "text")));
	} else if (entry.type === "custom_message") parts.push(partsText(entry.content));
	else if (entry.type === "branch_summary") parts.push(entry.summary);
	return parts
		.filter((part) => part !== undefined)
		.join(" ")
		.toLowerCase();
}

/** What Copy takes of `entry`: its whole text, a command's line, a summary; `undefined` for an entry without text. */
export function copyText(entry: SessionEntry): string | undefined {
	let text: string | undefined;
	switch (entry.type) {
		case "message": {
			const message = entry.message;
			if (message.role === "bashExecution") text = message.command;
			else if (message.role === "assistant") {
				text = textOf(message.content.filter((part) => part.type === "text")) || message.errorMessage;
			} else if (message.role === "toolResult") text = plainText(textOf(message.content));
			else if (message.role === "user" || message.role === "custom") text = textOf(message.content);
			break;
		}
		case "custom_message":
			text = textOf(entry.content);
			break;
		case "compaction":
		case "branch_summary":
			text = entry.summary;
			break;
		default:
			break;
	}
	return text?.trim() ? text : undefined;
}
