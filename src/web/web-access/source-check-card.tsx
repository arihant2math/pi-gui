// source_check's card: "Checked a claim against sources", described by the claim. The tool gathers passages about a
// claim from the web for the person to review. Its step shows the claim, the queries it searched with, what the
// check came to, and the sources as links, each over the passages quoted from it or why it couldn't be fetched.

import { firstLine, resultDetail, stringArg } from "../conversation/tools/call-text.ts";
import { defineToolCard, type ToolCardCall } from "../conversation/tools/card.ts";
import { ErrorBlock, Note, Part } from "../conversation/tools/detail-parts.tsx";
import { AskedList, LinkList, Words } from "./detail-parts.tsx";
import { messages } from "./messages.ts";
import { texts, type WebLink } from "./result-text.ts";

defineToolCard("source_check", {
	describe: () => ({ kind: "web", verb: messages.checked }),
	running: () => ({ kind: "web", verb: messages.checking }),
	// A failed call's second line is why it failed.
	description: (call) => (call.status === "failed" ? undefined : (firstLine(stringArg(call, "claim") ?? "") ?? "")),
	summary: messages.checkedClaims,
	detail: CheckDetail,
});

/** A property of a part of the tool's artifact, which may be anything. */
function field(value: unknown, name: string): unknown {
	return typeof value === "object" && value !== null ? (value as Record<string, unknown>)[name] : undefined;
}

function list(value: unknown): readonly unknown[] {
	return Array.isArray(value) ? value : [];
}

/** A passage's characters at most, as the tool cuts it for the model. */
const PASSAGE = 400;

/** A passage on one line, cut where too long. */
function quoted(text: string): string {
	const flat = text.replace(/\s+/g, " ").trim();
	return flat.length > PASSAGE ? `${flat.slice(0, PASSAGE)}…` : flat;
}

/**
 * The sources a check found, in its order, each with why its page couldn't be fetched or the passages of its page (a
 * provider's summary is no passage).
 */
function sourcesOf(artifact: unknown): readonly WebLink[] {
	const passages = list(field(artifact, "passages")).filter((each) => field(each, "origin") !== "provider_summary");
	return list(field(artifact, "sources")).flatMap((source) => {
		const url = field(source, "url");
		const title = field(source, "title");
		const error = field(source, "fetch_error");
		if (typeof url !== "string") return [];
		const own = passages.filter((each) => field(each, "source_rank") === field(source, "rank"));
		return [
			{
				url,
				title: typeof title === "string" ? title : undefined,
				error: typeof error === "string" ? error : undefined,
				passages: texts(own.map((each) => field(each, "text"))).map(quoted),
			},
		];
	});
}

/** What a check came to, by the tool's status, each said with the tool's reason. */
const FINDINGS: Readonly<Record<string, (why: string) => string>> = {
	supported: messages.supported,
	contradicted: messages.contradicted,
	unclear: messages.unclear,
	"missing-evidence": messages.noEvidence,
};

/** What the check came to and why, in words; none for a status the page doesn't know. */
function findingOf(artifact: unknown): string | undefined {
	const [assessment] = list(field(artifact, "claims"));
	const status = field(assessment, "status");
	const why = field(assessment, "rationale");
	return typeof status === "string" && typeof why === "string" ? FINDINGS[status]?.(why) : undefined;
}

/** source_check's step: the claim, the queries, what the check came to, the sources with their passages. */
function CheckDetail({ call }: ToolCardCall) {
	const claim = stringArg(call, "claim");
	const queries = texts(call.args.queries);
	const artifact = resultDetail(call, "artifact");
	const finding = findingOf(artifact);
	const sources = sourcesOf(artifact);
	return (
		<>
			{claim === undefined ? null : (
				<Part label={messages.claim}>
					<Words>{claim}</Words>
				</Part>
			)}
			{queries.length === 0 ? null : (
				<Part label={messages.query(queries.length)}>
					<AskedList asked={queries.map((text) => ({ text }))} />
				</Part>
			)}
			<ErrorBlock call={call} />
			{finding === undefined ? null : (
				<Part label={messages.finding}>
					<Words>{finding}</Words>
				</Part>
			)}
			{sources.length > 0 ? (
				<Part label={messages.sources}>
					<LinkList links={sources} />
				</Part>
			) : call.status === "done" ? (
				<Note>{messages.noSources}</Note>
			) : null}
		</>
	);
}
