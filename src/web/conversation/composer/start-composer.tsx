// The start screen's composer: the session composer's field, before there is a session. The same text field, Attach
// and Send, files of the chosen folder after `@`, pictures, and a draft of its own; in its footer the model and the
// thinking level the session will start on, picked here and kept by the start screen until it makes the session. A `!`
// line is the person's own command here too. No queueing and no built-in slash commands: there is no session yet to
// take them, and one that is sent is refused in words. What is written stays until the session has started with it,
// and nothing more is sent meanwhile, also from another folder's composer or after a return to the screen. Then only
// what was sent goes: what was added since goes on in the session's composer, or stays here if the person went
// elsewhere.

import { Composer, type ComposerActions } from "@earendil-works/elanor-react";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ImageInput, ModelInfo } from "../../../protocol/methods.ts";
import type { Activity, ModelRef } from "../../../protocol/session.ts";
import { addedSince } from "./added-since.ts";
import { type Message, type PasteChip, toText } from "./chips.tsx";
import styles from "./composer.module.css";
import { ComposerRoot } from "./composer-root.tsx";
import { conversationDraft, startDraft } from "./draft.ts";
import { LoadingModel, PickModel } from "./footer/model-item.tsx";
import { PickLevel } from "./footer/thinking-item.tsx";
import footerStyles from "./footer.module.css";
import { type FooterHost, FooterHostContext, type ModelPickerHandle } from "./footer-host.ts";
import { Field, MessagePrompt } from "./message-prompt.tsx";
import { messages } from "./messages.ts";
import { FieldNotice, keepFocusOnControls } from "./notices.tsx";
import { PictureStrip } from "./picture-strip.tsx";
import { ACCEPT, imageInputs, type LeftAttached, leaveAttached, type Pictures, usePictures } from "./pictures.ts";
import { SendOrStop } from "./send-button.tsx";
import { sendingOf } from "./sending.ts";
import { MessageSuggestions } from "./suggestions.tsx";
import { isTouch } from "./touch.ts";

const NOTHING: Message = [];
const NO_HISTORY: readonly Message[] = [];
/** What a session that doesn't exist yet does. */
const AT_REST: Activity = {
	running: false,
	compacting: undefined,
	summarizingBranch: false,
	retry: undefined,
	bash: undefined,
};

// Whether a session is being started with what is written: the draft's, as a composer that comes meanwhile shows it too.
let starting = false;
const listeners = new Set<() => void>();

function setStarting(now: boolean): void {
	starting = now;
	for (const changed of listeners) changed();
}

function subscribeStarting(changed: () => void): () => void {
	listeners.add(changed);
	return () => listeners.delete(changed);
}

/**
 * Takes the page's selection out of a message field that hasn't the focus, before its words are rewritten. The browser
 * would put it at the field's start, and Elanor's editor take that for the caret to restore when the focus comes back,
 * as when Settings close; without it, the editor keeps the caret it had, at most at the end of the new words.
 */
function releaseCaret(): void {
	const selection = document.getSelection();
	const at = selection?.anchorNode;
	const field = (at instanceof Element ? at : at?.parentElement)?.closest("[data-message]");
	if (field == null || (document.hasFocus() && document.activeElement === field)) return;
	selection?.removeAllRanges();
}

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

/** What the session to make starts with: a message, or the person's own command (a `!` line). */
export type FirstInput =
	| { kind: "prompt"; text: string; images: ImageInput[] }
	| { kind: "bash"; command: string; excludeFromContext: boolean };

/** What is attached on the start screen, and why something wasn't or another act failed. */
export interface StartAttached {
	readonly pictures: Pictures;
	readonly failure: string | undefined;
	setFailure(text: string | undefined): void;
	/** Both once every file being read is attached or refused, also when the screen is gone by then. */
	settled(): Promise<LeftAttached>;
}

/** The start screen's attached pictures: held by the screen, as another folder brings another composer. */
export function useStartAttached(): StartAttached {
	const [failure, show] = useState<string>();
	// The failure as it is before the next render, and after the last.
	const now = useRef<string>(undefined);
	const setFailure = useCallback((text: string | undefined) => {
		now.current = text;
		show(text);
	}, []);
	const pictures = usePictures(setFailure);
	const { ready } = pictures;
	const settled = useCallback(async () => ({ pictures: await ready(), failure: now.current }), [ready]);
	return { pictures, failure, setFailure, settled };
}

/**
 * The composer of the start screen: `onSend` takes the first input of the session to make in `cwd`, and calls
 * `onStarted` once that session started: with it right before the page goes there, with nothing where the page stays;
 * `choice` is what it starts on, none while it is read; `attached` is the screen's `useStartAttached`.
 */
export function StartComposer(props: {
	onSend(first: FirstInput, onStarted: (goingTo: string | undefined) => void): Promise<void>;
	cwd: string;
	choice: StartChoice | undefined;
	attached: StartAttached;
}): ReactNode {
	const { choice } = props;
	const { pictures, failure, setFailure, settled } = props.attached;
	const actions = useRef<ComposerActions<PasteChip>>(null);
	const draft = startDraft();
	const blocked = useSyncExternalStore(subscribeStarting, () => starting);
	const latest = useRef({ props, pictures });
	useLayoutEffect(() => {
		latest.current = { props, pictures };
	});
	const onSubmit = useCallback(
		async (value: Message) => {
			const { props, pictures } = latest.current;
			const text = toText(value).trim();
			const sending = sendingOf(text, pictures.list.length > 0, "steer", AT_REST);
			if (starting || sending.kind === "nothing") return;
			if (sending.kind === "command") return setFailure(messages.commandNeedsSession(sending.command.name));
			setStarting(true);
			setFailure(undefined);
			// A command takes no pictures: they go on to the session's composer.
			const sent = sending.kind === "bash" ? [] : await pictures.ready();
			const first: FirstInput =
				sending.kind === "bash" ? sending : { kind: "prompt", text, images: imageInputs(sent) };
			await props.onSend(first, (goingTo) => {
				const added = addedSince(value, draft.read());
				actions.current?.clearHistory();
				for (const { id } of sent) pictures.remove(id);
				if (goingTo === undefined) {
					releaseCaret();
					return draft.write(added);
				}
				// Before the page goes there, so the session's composer comes with it and has the caret at its end.
				const theirs = conversationDraft(goingTo, "main");
				theirs.write(added);
				leaveAttached(theirs, settled());
				draft.write(NOTHING);
			});
			setStarting(false);
		},
		[draft, setFailure, settled],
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
			<Field>
				<MessagePrompt history={NO_HISTORY} sendAs={send} />
				<Composer.Controls className={styles.controls}>
					<Composer.Attach
						accept={ACCEPT}
						aria-label={messages.attach}
						className={styles.attach}
						data-composer-attach=""
					/>
					<SendOrStop attached={attached} blocked={blocked} menu={false} sendAs={undefined} stop={undefined} />
				</Composer.Controls>
			</Field>
		),
		[send, attached, blocked],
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
