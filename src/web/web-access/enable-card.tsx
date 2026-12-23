// web_enable's card: "Turned on web access". pi-web-access starts a session with this tool alone; calling it makes
// the web tools available from the agent's next request. Its step names the tools it turned on.

import { resultDetail } from "../conversation/tools/call-text.ts";
import { defineToolCard, type ToolCardCall } from "../conversation/tools/card.ts";
import { ErrorBlock, Note } from "../conversation/tools/detail-parts.tsx";
import { messages } from "./messages.ts";
import { texts } from "./result-text.ts";

defineToolCard("web_enable", {
	describe: () => ({ kind: "web", verb: messages.enabled }),
	running: () => ({ kind: "web", verb: messages.enabling }),
	summary: messages.enabledWeb,
	detail: EnableDetail,
});

/** web_enable's step: the tools it turned on, or why it failed. */
function EnableDetail({ call }: ToolCardCall) {
	if (call.status === "failed") return <ErrorBlock call={call} />;
	const names = texts(resultDetail(call, "enabled"));
	return names.length === 0 ? null : <Note>{messages.tools(names)}</Note>;
}
