// The cards of grep and find: "Searched" a pattern, described by the folder and the files searched. Both count as
// searches in a run's summary. Their steps show what they found (`listing-detail.tsx`).

import type { Call } from "../model/rows.ts";
import { errorText, firstLine, resultDetail, stringArg } from "./call-text.ts";
import { type CallPlace, defineToolCard, type Label, type ToolCard, type ToolCardCall } from "./card.ts";
import { ListingDetail } from "./listing-detail.tsx";
import { messages } from "./messages.ts";
import { shownPath } from "./paths.ts";

function label(call: Call, verb: string): Label {
	return { kind: "search", verb, object: stringArg(call, "pattern"), code: true };
}

/** Where a search looked: its folder as shown from `place` (not the conversation's own), then the files it kept to. */
function where(call: Call, place: CallPlace): string | undefined {
	const path = shownPath(stringArg(call, "path") ?? place.cwd, place.cwd);
	const parts = [path === "." ? undefined : path, stringArg(call, "glob")];
	return parts.filter((each) => each !== undefined).join(" · ") || undefined;
}

const words: ToolCard = {
	describe: (call) => label(call, messages.searched),
	running: (call) => label(call, messages.searching),
	description: (call, place) => firstLine(errorText(call) ?? "") ?? where(call, place),
	summary: messages.searchedTimes,
};

defineToolCard("grep", { ...words, detail: GrepDetail });
defineToolCard("find", { ...words, detail: FindDetail });

/** grep's step: the matching lines. */
function GrepDetail({ call }: ToolCardCall) {
	const limit = resultDetail(call, "matchLimitReached");
	return (
		<ListingDetail
			call={call}
			none="No matches found"
			nothing={messages.nothingFound}
			limit={typeof limit === "number" ? messages.matchLimit(limit) : undefined}
		/>
	);
}

/** find's step: the files found. */
function FindDetail({ call }: ToolCardCall) {
	const limit = resultDetail(call, "resultLimitReached");
	return (
		<ListingDetail
			call={call}
			none="No files found matching pattern"
			nothing={messages.nothingFound}
			limit={typeof limit === "number" ? messages.fileLimit(limit) : undefined}
		/>
	);
}
