// ls's card: "Listed" a folder, the conversation's own when it names none. Its step shows the folder's entries
// (`listing-detail.tsx`).

import type { Call } from "../model/rows.ts";
import { resultDetail, stringArg } from "./call-text.ts";
import { type CallPlace, defineToolCard, type Label, type ToolCardCall } from "./card.ts";
import { ListingDetail } from "./listing-detail.tsx";
import { messages } from "./messages.ts";
import { shownPath } from "./paths.ts";

function label(call: Call, place: CallPlace, verb: string): Label {
	return { kind: "read", verb, object: shownPath(stringArg(call, "path") ?? place.cwd, place.cwd) };
}

defineToolCard("ls", {
	describe: (call, place) => label(call, place, messages.listed),
	running: (call, place) => label(call, place, messages.listing),
	summary: messages.listedFolders,
	detail: LsDetail,
});

/** ls's step: the folder's entries. */
function LsDetail({ call }: ToolCardCall) {
	const limit = resultDetail(call, "entryLimitReached");
	return (
		<ListingDetail
			call={call}
			none="(empty directory)"
			nothing={messages.emptyFolder}
			limit={typeof limit === "number" ? messages.entryLimit(limit) : undefined}
		/>
	);
}
