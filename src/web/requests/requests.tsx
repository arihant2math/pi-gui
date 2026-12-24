// What a session's agent, or one of pi's extensions, asks the person and waits for: the oldest waiting request as a
// sheet over the session's area. Answered, it leaves and the next one shows; the sheet stays while any waits.

import type { ReactNode } from "react";
import type { UiRequest } from "../../protocol/session.ts";
import type { PendingRequest } from "../stores/open-sessions.ts";
import { useAnswering } from "./answering.ts";
import { useForgetEntered } from "./entered.ts";
import { RequestCard } from "./request-card.tsx";
import { Sheet } from "./sheet.tsx";

/** The sheet of `session`'s oldest waiting request; nothing while none waits. Mount it in the session's positioned area. */
export function Requests({ session, requests }: { session: string; requests: readonly PendingRequest[] }): ReactNode {
	const oldest = requests[0];
	if (oldest === undefined) return null;
	return (
		<Sheet>
			<Waiting count={requests.length} key={oldest.request.id} request={oldest.request} session={session} />
		</Sheet>
	);
}

/** One request's card with the sending of its answer; keyed by the request, so each has fields of its own. */
function Waiting({ session, request, count }: { session: string; request: UiRequest; count: number }) {
	useForgetEntered(session, request.id);
	return <RequestCard count={count} request={request} {...useAnswering(session, request.id)} />;
}
