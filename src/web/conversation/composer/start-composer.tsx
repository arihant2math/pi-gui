// The start screen's composer: the session composer's field alone, before there is a session. The same text field,
// Attach and Send, files of the chosen folder after `@`, pictures, and a draft of its own; no footer, no queueing and
// no slash commands: there is no session yet to take them.

import { Composer, type ComposerActions } from "@earendil-works/elanor-react";
import { type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ImageInput } from "../../../protocol/methods.ts";
import { type Message, type PasteChip, toText } from "./chips.tsx";
import styles from "./composer.module.css";
import { ComposerRoot } from "./composer-root.tsx";
import { startDraft } from "./draft.ts";
import { MessagePrompt } from "./message-prompt.tsx";
import { messages } from "./messages.ts";
import { FieldNotice, keepFocusOnControls } from "./notices.tsx";
import { PictureStrip } from "./picture-strip.tsx";
import { imageInputs, usePictures } from "./pictures.ts";
import { SendOrStop } from "./send-button.tsx";
import { MessageSuggestions } from "./suggestions.tsx";

const NOTHING: Message = [];
const NO_HISTORY: readonly Message[] = [];

/** The composer of the start screen: `onSend` takes the first message of the session to make in `cwd`. */
export function StartComposer(props: { onSend(text: string, images: ImageInput[]): void; cwd: string }): ReactNode {
	const actions = useRef<ComposerActions<PasteChip>>(null);
	const draft = startDraft();
	const [failure, setFailure] = useState<string>();
	const pictures = usePictures(setFailure);
	const latest = useRef({ props, pictures });
	useLayoutEffect(() => {
		latest.current = { props, pictures };
	});
	const onSubmit = useCallback(
		(value: Message) => {
			const { props, pictures } = latest.current;
			const text = toText(value).trim();
			if (text === "" && pictures.list.length === 0) return;
			actions.current?.clearHistory();
			draft.write(NOTHING);
			setFailure(undefined);
			props.onSend(text, imageInputs(pictures.list));
			pictures.clear();
		},
		[draft],
	);
	const send = useCallback(() => actions.current?.submit(), []);
	const attached = pictures.list.length > 0;
	const field = useMemo(
		() => (
			<Composer.InputGroup data-composer-field="">
				<MessagePrompt history={NO_HISTORY} sendAs={send} />
				<Composer.Controls className={styles.controls}>
					<Composer.Attach
						accept="image/*"
						aria-label={messages.attach}
						className={styles.attach}
						data-composer-attach=""
					/>
					<SendOrStop attached={attached} blocked={false} menu={false} sendAs={undefined} stop={undefined} />
				</Composer.Controls>
			</Composer.InputGroup>
		),
		[send, attached],
	);
	return (
		<ComposerRoot actions={actions} draft={draft} historyKey="start" onAttach={pictures.add} onSubmit={onSubmit}>
			<Composer.Panel className={styles.panel} data-composer="">
				<Composer.Header className={styles.notices} onMouseDown={keepFocusOnControls}>
					{failure === undefined ? null : (
						<FieldNotice onClose={() => setFailure(undefined)} semantic="negative" text={failure} />
					)}
					<PictureStrip onRemove={pictures.remove} pictures={pictures.list} />
				</Composer.Header>
				{field}
			</Composer.Panel>
			<MessageSuggestions commands={undefined} cwd={props.cwd} />
		</ComposerRoot>
	);
}
