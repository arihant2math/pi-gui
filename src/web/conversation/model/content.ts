// A message's content as rows draw it: its text, its images, a skill's block taken apart.

import type { AssistantMessage, ImageContent, TextContent } from "@earendil-works/pi-ai";

/** A message's or a result's content: a text, or parts. */
export type Content = string | readonly (TextContent | ImageContent)[];

const NO_IMAGES: readonly ImageContent[] = [];

/** The text of `content`: the string, or its text parts joined by blank lines. */
export function textOf(content: Content): string {
	if (typeof content === "string") return content;
	return content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n\n");
}

const PICTURE_NOTES =
	/(?:\s*\[Image(?:: original \d+x\d+, displayed at \d+x\d+\.[^\]\n]*| converted from \S+ to \S+\.)\])+\s*$/;

/** What the person wrote in `content`: without the notes pi ends a message with for the model, one per picture it changed. */
export function saidOf(content: Content): string {
	return textOf(content).replace(PICTURE_NOTES, "");
}

/** The images of `content`. */
export function imagesOf(content: Content): readonly ImageContent[] {
	if (typeof content === "string") return NO_IMAGES;
	const images = content.filter((part) => part.type === "image");
	return images.length === 0 ? NO_IMAGES : images;
}

/** An answer's text and thinking: its text parts and its thinking parts, each joined by blank lines. */
export function answerOf(message: Pick<AssistantMessage, "content">): { text: string; thinking: string } {
	const text: string[] = [];
	const thinking: string[] = [];
	for (const part of message.content) {
		if (part.type === "text") text.push(part.text);
		else if (part.type === "thinking" && part.thinking.trim() !== "") thinking.push(part.thinking);
	}
	return { text: text.join("\n\n"), thinking: thinking.join("\n\n") };
}

const SKILL = /^<skill name="([^"]*)" location="[^"]*">\n[\s\S]*?\n<\/skill>(?:\n\n([\s\S]*))?$/;

/**
 * A message that calls a skill, taken apart: the skill's name and what the person wrote after it. pi sends the
 * skill's whole text as the message; the transcript shows the name.
 */
export function skillOf(text: string): { name: string; text: string } | undefined {
	const match = SKILL.exec(text);
	return match === null ? undefined : { name: match[1]!, text: match[2] ?? "" };
}

const SUMMARY_LEAD =
	/^The user explored a different conversation branch before returning here\.\s*Summary of that exploration:\s*/;

/** A branch summary's own words: pi leads each with a sentence for the model, which says nothing to a reader. */
export function branchSummaryText(summary: string): string {
	return summary.replace(SUMMARY_LEAD, "");
}
