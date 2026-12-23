// A request's answer on its way to the agent: what is being sent, and why the last send failed.

import { useState } from "react";
import type { UiRequest, UiResponse } from "../../protocol/session.ts";
import { errorText } from "../notices/notices.ts";
import { useOpenSessions } from "../stores/open-sessions.ts";
import { messages } from "./messages.ts";

/** How a request is answered: the response on its way, the words of a send that failed, and the one way to answer. */
export interface Answering {
	sending: UiResponse | undefined;
	failed: string | undefined;
	onAnswer(response: UiResponse): void;
}

/** What a kind's part of the card is given: its request, and how it is answered. */
export type KindProps<K extends UiRequest["kind"]> = Answering & { request: Extract<UiRequest, { kind: K }> };

/** The answer that gives none. */
export const CANCELLED: UiResponse = { kind: "cancelled" };

/** Answers the request `id` of `session`. A sent answer takes the request away; a failed one stays to be sent again. */
export function useAnswering(session: string, id: string): Answering {
	const sessions = useOpenSessions();
	const [sending, setSending] = useState<UiResponse>();
	const [failed, setFailed] = useState<string>();
	return {
		sending,
		failed,
		onAnswer: (response) => {
			setSending(response);
			setFailed(undefined);
			sessions.respond(session, id, response).catch((error: unknown) => {
				setSending(undefined);
				setFailed(messages.couldntSend(errorText(error)));
			});
		},
	};
}
