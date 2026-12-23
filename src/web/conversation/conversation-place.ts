// What the views of one conversation share that stays the same while it is shown: which conversation it is, where it
// works, and the composer beside the transcript. A conversation's state is not here: it changes with every token, and
// rows that read a context render with it.

import { createContext, type RefObject, use } from "react";
import type { ImageInput } from "../../protocol/methods.ts";
import type { ConversationId } from "../../protocol/session.ts";

/** A message the page keeps until a compaction ends: pi takes none while it compacts. */
export interface HeldSend {
	text: string;
	images: ImageInput[];
}

/** What the transcript asks of the composer. */
export interface ComposerHandle {
	/** Puts `text` in front of the draft and focuses the field. */
	insert(text: string): void;
	/** Puts `text` into the draft if nothing is written, as pi's editor takes a message gone back to; answers whether it did. */
	offer(text: string): boolean;
	/** Attaches the pictures among `files`. */
	attach(files: readonly File[]): void;
	focus(): void;
}

/** The conversation a view belongs to. */
export interface ConversationPlace {
	session: string;
	conversation: ConversationId;
	cwd: string;
	composer: RefObject<ComposerHandle | null>;
	/** Takes the held message at `index` out of the page's queue and answers it. */
	takeHeld(index: number): HeldSend | undefined;
	/** What Escape does in the empty composer while nothing goes on (pi's double Escape); the feature that has it sets it. */
	emptyEscape: RefObject<(() => void) | null>;
}

/** The conversation the tree below shows. */
export const ConversationPlaceContext = createContext<ConversationPlace | undefined>(undefined);

/** The conversation this view belongs to. */
export function useConversationPlace(): ConversationPlace {
	const place = use(ConversationPlaceContext);
	if (place === undefined) throw new Error("useConversationPlace needs a ConversationView above it");
	return place;
}
