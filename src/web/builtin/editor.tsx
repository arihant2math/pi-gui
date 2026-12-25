// pi's "external editor" key (Ctrl+G in pi) in a page: the message being written, in a sheet with room for a long
// one. Done puts the text back into the composer, the caret after it; a long paste shown short there is its whole
// text here, as pi hands its editor the expanded text. The session draws the sheet and opens it on the main
// conversation's message, from any pane; the side chat handles the command itself, for its own. A lost connection
// takes the side chat away until it is read again, so a sheet drawn there would go with what was written in it.

import { Button, TextArea } from "@earendil-works/elanor-react";
import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from "react";
import type { ConversationId } from "../../protocol/session.ts";
import { defineCommand, useCommand } from "../commands/commands.ts";
import {
	type ComposerHandle,
	conversationDraft,
	defineConversationHandlers,
	toText,
	useConversationPlace,
} from "../conversation/index.ts";
import { Modal } from "../kit/overlays.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import styles from "./editor.module.css";
import { messages } from "./messages.ts";
import type { SessionWorld } from "./world.ts";

const EditDraft = defineCommand({
	id: "app.editor.external",
	title: messages.editDraft,
	searchTerms: ["External editor", "Expand message"],
});

/** What opens the sheet of each session showing, on the message of one of its conversations. */
const openers = new Map<string, (conversation: ConversationId) => void>();

/** The composer of each conversation showing, by its draft. */
const composers = new Map<object, RefObject<ComposerHandle | null>>();

function DraftEditor({ world: { session } }: { world: SessionWorld }) {
	const [edited, setEdited] = useState<ConversationId>();
	useLayoutEffect(() => {
		openers.set(session, setEdited);
		return () => {
			if (openers.get(session) === setEdited) openers.delete(session);
		};
	}, [session]);
	useCommand(EditDraft, () => setEdited("main"));
	return edited === undefined ? null : (
		<EditorSheet conversation={edited} onClose={() => setEdited(undefined)} session={session} />
	);
}

/**
 * Names the conversation's composer to the sheet, and handles the command where the focus is in another conversation
 * than the main one: for the message written there.
 */
function EditOwnDraft() {
	const { session, conversation, composer } = useConversationPlace();
	useLayoutEffect(() => {
		const draft = conversationDraft(session, conversation);
		composers.set(draft, composer);
		return () => {
			if (composers.get(draft) === composer) composers.delete(draft);
		};
	}, [session, conversation, composer]);
	useCommand(EditDraft, conversation === "main" ? undefined : () => openers.get(session)?.(conversation));
	return null;
}

/** The sheet over one opening: it starts with the draft as it is, and writes it back on Done. */
function EditorSheet({
	session,
	conversation,
	onClose,
}: {
	session: string;
	conversation: ConversationId;
	onClose: () => void;
}) {
	const draft = conversationDraft(session, conversation);
	const [text, setText] = useState(() => toText(draft.read()));
	const field = useRef<HTMLTextAreaElement>(null);
	// Writing goes on where the message ended.
	const atEnd = useCallback((element: HTMLTextAreaElement | null) => {
		field.current = element;
		element?.setSelectionRange(element.value.length, element.value.length);
	}, []);
	const done = () => {
		// Written by the composer, which moves its caret too; one that is away (a lost connection) finds the draft.
		const composer = composers.get(draft)?.current;
		if (composer) composer.replace(text);
		else draft.write(text === "" ? [] : [text]);
		onClose();
	};
	return (
		<Modal.Root
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
			open
		>
			<Modal.Portal>
				<Modal.Backdrop />
				<Modal.Viewport>
					<Modal.Popup className={styles.sheet} data-draft-editor="" initialFocus={field}>
						<Modal.Title>{messages.editorTitle}</Modal.Title>
						<Modal.Body className={styles.body}>
							<TextArea
								aria-label={messages.editorTitle}
								className={styles.text}
								onKeyDown={(event) => {
									if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
									event.preventDefault();
									done();
								}}
								onValueChange={setText}
								ref={atEnd}
								value={text}
							/>
						</Modal.Body>
						<Modal.Actions>
							<Modal.Close render={<Button hierarchy="secondary" />}>{messages.cancel}</Modal.Close>
							<Button data-draft-editor-done="" onClick={done}>
								{messages.editorDone}
							</Button>
						</Modal.Actions>
					</Modal.Popup>
				</Modal.Viewport>
			</Modal.Portal>
		</Modal.Root>
	);
}

defineSessionBuiltin({ view: DraftEditor });
defineConversationHandlers(EditOwnDraft);
