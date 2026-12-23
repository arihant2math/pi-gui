// The conversation pane: the transcript over the composer, the whole of it a drop zone for pictures. What the two
// share that belongs to this page alone lives here: the messages kept until a compaction ends, and the `!` command
// this page started.

import { type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ConversationId } from "../../protocol/session.ts";
import { SessionComposer } from "./composer/session-composer.tsx";
import {
	type ComposerHandle,
	type ConversationPlace,
	ConversationPlaceContext,
	type HeldSend,
} from "./conversation-place.ts";
import styles from "./conversation-view.module.css";
import type { ConversationState } from "./model/state.ts";
import { AttachDrop } from "./transcript/attach-drop.tsx";
import { TranscriptDock } from "./transcript/dock.tsx";
import { messages } from "./transcript/messages.ts";
import { PictureViewer } from "./transcript/pictures.tsx";
import { Transcript } from "./transcript/transcript.tsx";

/** What `ConversationView` takes. */
export interface ConversationViewProps {
	session: string;
	conversation: ConversationId;
	state: ConversationState;
}

/** The conversation pane: the transcript over the composer. */
export function ConversationView(props: ConversationViewProps): ReactNode {
	// Another conversation is another view: its list, its reveals and what it holds start anew.
	return <View key={`${props.session} ${props.conversation}`} {...props} />;
}

function View({ session, conversation, state }: ConversationViewProps) {
	const composer = useRef<ComposerHandle>(null);
	const [held, setHeld] = useState<readonly HeldSend[]>([]);
	const [ownCommand, setOwnCommand] = useState<string>();
	const heldNow = useRef(held);
	useLayoutEffect(() => {
		heldNow.current = held;
	});
	const takeHeld = useCallback((index: number) => {
		const taken = heldNow.current[index];
		setHeld((now) => now.filter((each) => each !== taken));
		return taken;
	}, []);
	const { cwd } = state;
	const place = useMemo<ConversationPlace>(
		() => ({ session, conversation, cwd, composer, takeHeld }),
		[session, conversation, cwd, takeHeld],
	);
	return (
		<ConversationPlaceContext value={place}>
			<PictureViewer>
				<AttachDrop to={composer}>
					<section className={styles.view} aria-label={messages.conversation}>
						<Transcript state={state} held={held} ownCommand={ownCommand} />
						<TranscriptDock>
							<SessionComposer
								ref={composer}
								session={session}
								conversation={conversation}
								state={state}
								held={held}
								onHeldChange={setHeld}
								onBashCommand={setOwnCommand}
							/>
						</TranscriptDock>
					</section>
				</AttachDrop>
			</PictureViewer>
		</ConversationPlaceContext>
	);
}
