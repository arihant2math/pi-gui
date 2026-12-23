// pi's "external editor" key (Ctrl+G in pi) in a page: the message being written, in a sheet with room for a long
// one. Done puts the text back into the composer; a long paste shown short there is its whole text here, as pi hands
// its editor the expanded text.

import { Button, Modal, TextArea } from "@earendil-works/elanor-react";
import { useCallback, useRef, useState } from "react";
import { defineCommand, useCommand } from "../commands/commands.ts";
import { ScopeContext, useScope } from "../commands/scope.ts";
import { conversationDraft, toText } from "../conversation/index.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import styles from "./editor.module.css";
import { messages } from "./messages.ts";
import type { SessionWorld } from "./world.ts";

const EditDraft = defineCommand({
	id: "app.editor.external",
	title: messages.editDraft,
	searchTerms: ["External editor", "Expand message"],
});

function DraftEditor({ world }: { world: SessionWorld }) {
	const [open, setOpen] = useState(false);
	useCommand(EditDraft, () => setOpen(true));
	return open ? <EditorSheet onClose={() => setOpen(false)} session={world.session} /> : null;
}

/** The sheet over one opening: it starts with the draft as it is, and writes it back on Done. */
function EditorSheet({ session, onClose }: { session: string; onClose: () => void }) {
	const draft = conversationDraft(session, "main");
	const [text, setText] = useState(() => toText(draft.read()));
	const field = useRef<HTMLTextAreaElement>(null);
	// Writing goes on where the message ended.
	const atEnd = useCallback((element: HTMLTextAreaElement | null) => {
		field.current = element;
		element?.setSelectionRange(element.value.length, element.value.length);
	}, []);
	// A modal command scope: a key pressed in the sheet never runs a command of the session under it.
	const { scope, ref } = useScope({ modal: true });
	const done = () => {
		draft.write(text === "" ? [] : [text]);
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
					<Modal.Popup className={styles.sheet} data-draft-editor="" initialFocus={field} ref={ref}>
						<ScopeContext value={scope}>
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
						</ScopeContext>
					</Modal.Popup>
				</Modal.Viewport>
			</Modal.Portal>
		</Modal.Root>
	);
}

defineSessionBuiltin({ view: DraftEditor });
