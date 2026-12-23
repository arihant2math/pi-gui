// A named state of a conversation for the fixture page: a snapshot, and the events that followed it.

import type { SessionEvent, SessionSnapshot } from "../../../protocol/session.ts";

/** A conversation in a named state. */
export interface ConversationFixture {
	/** Its name in an address: "run-going". */
	id: string;
	/** Its name in the fixture list: "A run going on". */
	title: string;
	snapshot: SessionSnapshot;
	/** Events applied on top of the snapshot, in order; the state shown is the one after the last. */
	events?: SessionEvent[];
	/** The person's pi settings where the state needs some: none are pi's defaults. */
	settings?: Record<string, unknown>;
}
