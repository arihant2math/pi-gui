// The start screen's composer: the session composer's field, before there is a session. The same text field, Attach
// and Send, files of the chosen folder after `@`, pictures, and a draft of its own; in its footer the model and the
// thinking level the session will start on, picked here and kept by the start screen until it makes the session. No
// queueing and no slash commands: there is no session yet to take them. What is written stays until the session has
// started with it, and nothing more is sent meanwhile.

import { Composer, type ComposerActions } from "@earendil-works/elanor-react";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ImageInput, ModelInfo } from "../../../protocol/methods.ts";
import type { ModelRef } from "../../../protocol/session.ts";
import { type Message, type PasteChip, toText } from "./chips.tsx";
import styles from "./composer.module.css";
import { ComposerRoot } from "./composer-root.tsx";
import { startDraft } from "./draft.ts";
import { LoadingModel, PickModel } from "./footer/model-item.tsx";
import { PickLevel } from "./footer/thinking-item.tsx";
import footerStyles from "./footer.module.css";
import { type FooterHost, FooterHostContext, type ModelPickerHandle } from "./footer-host.ts";
import { MessagePrompt } from "./message-prompt.tsx";
import { messages } from "./messages.ts";
import { FieldNotice, keepFocusOnControls } from "./notices.tsx";
import { PictureStrip } from "./picture-strip.tsx";
import { imageInputs, type Pictures, usePictures } from "./pictures.ts";
import { SendOrStop } from "./send-button.tsx";
import { MessageSuggestions } from "./suggestions.tsx";
import { isTouch } from "./touch.ts";

const NOTHING: Message = [];
const NO_HISTORY: readonly Message[] = [];

/** What the session to make starts on, as the footer's pickers show it, and how a pick changes it. */
export interface StartChoice {
	/** None where no provider is signed in. */
	model: ModelRef | undefined;
	/** The models of the cycle: they stand first in the list. */
	scoped: readonly ModelRef[];
	level: ThinkingLevel;
	/** The levels the model thinks at. */
	levels: readonly ThinkingLevel[];
	pickModel(model: ModelInfo): void;
	pickLevel(level: ThinkingLevel): void;
}

/** What is attached on the start screen, and why something wasn't or another act failed. */
export interface StartAttached {
	readonly pictures: Pictures;
	readonly failure: string | undefined;
	setFailure(text: string | undefined): void;
}

/** The start screen's attached pictures: held by the screen, as another folder brings another composer. */
export function useStartAttached(): StartAttached {
	const [failure, setFailure] = useState<string>();
	const pictures = usePictures(setFailure);
	return { pictures, failure, setFailure };
}

/**
 * The composer of the start screen: `onSend` takes the first message of the session to make in `cwd` and answers
 * whether that session started; `choice` is what it starts on, none while it is read; `attached` is the screen's
 * `useStartAttached`.
 */
export function StartComposer(props: {
	onSend(text: string, images: ImageInput[]): Promise<boolean>;
	cwd: string;
	choice: StartChoice | undefined;
	attached: StartAttached;
}): ReactNode {
	const { choice } = props;
	const { pictures, failure, setFailure } = props.attached;
	const actions = useRef<ComposerActions<PasteChip>>(null);
	const draft = startDraft();
	// A session is being started with what is written.
	const [starting, setStarting] = useState(false);
	const latest = useRef({ props, pictures, starting });
	useLayoutEffect(() => {
		latest.current = { props, pictures, starting };
	});
	const onSubmit = useCallback(
		async (value: Message) => {
			const { props, pictures, starting } = latest.current;
			const text = toText(value).trim();
			if (starting || (text === "" && pictures.list.length === 0)) return;
			// At once, not a render later: a second Enter comes sooner than that.
			latest.current.starting = true;
			setStarting(true);
			setFailure(undefined);
			if (await props.onSend(text, imageInputs(await pictures.ready()))) {
				actions.current?.clearHistory();
				draft.write(NOTHING);
				pictures.clear();
			}
			setStarting(false);
		},
		[draft, setFailure],
	);
	const send = useCallback(() => actions.current?.submit(), []);
	const modelPicker = useRef<ModelPickerHandle>(null);
	const host = useMemo<FooterHost>(
		() => ({
			fail: setFailure,
			// Not on a touch screen: the focus would raise the keyboard unasked.
			focus: () => (isTouch() ? undefined : actions.current?.focus({ at: "caret" })),
			modelPicker,
		}),
		[setFailure],
	);
	const pickModel = useCallback(async (model: ModelInfo) => latest.current.props.choice?.pickModel(model), []);
	const pickLevel = useCallback(async (level: ThinkingLevel) => latest.current.props.choice?.pickLevel(level), []);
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
					<SendOrStop attached={attached} blocked={starting} menu={false} sendAs={undefined} stop={undefined} />
				</Composer.Controls>
			</Composer.InputGroup>
		),
		[send, attached, starting],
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
				<Composer.Footer data-composer-footer="">
					<FooterHostContext value={host}>
						<div className={footerStyles.pickers}>
							{choice === undefined ? (
								<LoadingModel />
							) : (
								<PickModel
									chosen={choice.model}
									live
									onPick={pickModel}
									routed={undefined}
									scoped={choice.scoped}
								/>
							)}
							{choice === undefined || choice.levels.length < 2 ? null : (
								<PickLevel level={choice.level} levels={choice.levels} onPick={pickLevel} />
							)}
						</div>
					</FooterHostContext>
				</Composer.Footer>
			</Composer.Panel>
			<MessageSuggestions commands={undefined} cwd={props.cwd} />
		</ComposerRoot>
	);
}
