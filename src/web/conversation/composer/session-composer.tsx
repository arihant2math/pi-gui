// A conversation's composer (after Pi Roam's plugins/transcript/composer.tsx and session-composer.tsx): Elanor's
// `Composer` with pi's rules. Enter sends and, while a run goes on, steers; Queue waits for the run's end; a built-in
// slash command runs here; a `!` line is the person's own command; what is sent while pi compacts waits at the host
// as a queued message. Escape and Stop stop what goes on, and a stopped run's queued messages come back in front of
// the draft. A send empties the field at once, so one can go on writing; a refused one comes back,
// pictures and all, before what was written since. What is sent while the session's process still starts stays in the
// field until then, and goes as it is up. The draft is kept per conversation on this device.

import { Composer, type ComposerActions, type ComposerSubmitDetails } from "@earendil-works/elanor-react";
import {
	type ReactNode,
	type Ref,
	useCallback,
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import type { ConversationId } from "../../../protocol/session.ts";
import { useCommand } from "../../commands/commands.ts";
import { isImeKey } from "../../commands/key-events.ts";
import type { Stored } from "../../kit/stored.ts";
import { errorText } from "../../notices/notices.ts";
import { offerText, signInOffer } from "../../settings/providers/auth-errors.ts";
import { useSignInLink } from "../../settings/providers/wanted.ts";
import { useModels } from "../../stores/models.ts";
import { useOpenSessions } from "../../stores/open-sessions.ts";
import { CallInterrupted, useServer } from "../../transport/server.ts";
import { type ComposerHandle, useConversationPlace } from "../conversation-place.ts";
import type { ConversationState } from "../model/state.ts";
import { sentTexts } from "../model/summary.ts";
import { addedSince } from "./added-since.ts";
import { type Message, type PasteChip, toText } from "./chips.tsx";
import styles from "./composer.module.css";
import { Dequeue, isKeyOf, Stop } from "./composer-keys.ts";
import { ComposerRoot, focusEnd } from "./composer-root.tsx";
import { conversationDraft, withInFront } from "./draft.ts";
import footerStyles from "./footer.module.css";
import { ComposerFooter } from "./footer.tsx";
import { type FooterHost, FooterHostContext, type ModelPickerHandle } from "./footer-host.ts";
import { recallHistory } from "./history.ts";
import { useKeyboardUp } from "./keyboard.ts";
import { bashMode, Field, MessagePrompt } from "./message-prompt.tsx";
import { messages } from "./messages.ts";
import { FieldNotice, keepFocusOnControls, type NoticeAction } from "./notices.tsx";
import { PictureStrip } from "./picture-strip.tsx";
import { ACCEPT, imageInputs, type Picture, takeLeftAttached, usePictures } from "./pictures.ts";
import { SendOrStop } from "./send-button.tsx";
import { type Behavior, sendingOf, stoppingOf } from "./sending.ts";
import { type CommandSource, MessageSuggestions } from "./suggestions.tsx";
import { isTouch, useTouch } from "./touch.ts";
import { Widgets } from "./widgets.tsx";

/** What a conversation's view gives its composer. */
export interface SessionComposerProps {
	session: string;
	conversation: ConversationId;
	/** Changes with every event. */
	state: ConversationState;
	/** A message or a `!` command is being sent: it and its answer come at the transcript's end. */
	onSend(): void;
	/** What the empty field says, where the conversation has words of its own for it. */
	placeholder?: string;
	ref?: Ref<ComposerHandle>;
}

const NOTHING: Message = [];
const NO_TEXTS: readonly string[] = [];

/** The last text an extension put into each draft, by its number: a composer that comes back never takes it twice. */
const putsTaken = new WeakMap<Stored<Message>, number>();

/** A conversation's composer: see the file's head. */
export function SessionComposer(props: SessionComposerProps): ReactNode {
	const { session, conversation, state } = props;
	const { activity, model } = state.session;
	const server = useServer();
	const { emptyEscape } = useConversationPlace();
	// Any conversation's: the sheet lies over the whole session.
	const open = useOpenSessions();
	const behindRequest = useSyncExternalStore(open.subscribe, () => (open.read(session)?.requests.length ?? 0) > 0);
	const touch = useTouch();
	const keyboardUp = useKeyboardUp(touch);
	const actions = useRef<ComposerActions<PasteChip>>(null);
	const draft = conversationDraft(session, conversation);
	// The last thing pi refused, in its words, until closed or the next send.
	const [failure, setFailure] = useState<string>();
	const pictures = usePictures(setFailure);
	const { restore } = pictures;
	// What was attached on the start screen while this session started, and its notice for what wasn't.
	useEffect(() => {
		takeLeftAttached(draft)?.then(({ pictures, failure }) => {
			restore(pictures);
			if (failure !== undefined) setFailure(failure);
		});
	}, [draft, restore]);
	// What this page sent, for the arrow keys: slash commands and `!` lines never reach the conversation's entries.
	const [sentHere, setSentHere] = useState(NO_TEXTS);
	// The latest props for the handlers below, so they keep their identity and the memoized parts do not render.
	const latest = useRef({ props, pictures });
	useLayoutEffect(() => {
		latest.current = { props, pictures };
	});

	// Not on a touch screen: the focus would raise the keyboard unasked.
	const focusText = useCallback(() => {
		if (!isTouch()) actions.current?.focus({ at: "caret" });
	}, []);
	// The field shows a draft written here a render later: the caret goes to its end then.
	const write = useCallback(
		(value: Message, focus: "always" | "unless-touch" | "never") => {
			draft.write(value);
			if (focus === "always" || (focus === "unless-touch" && !isTouch()))
				requestAnimationFrame(() => focusEnd(actions.current));
		},
		[draft],
	);
	const fail = useCallback(
		(words: (why: string) => string) => (error: unknown) => setFailure(words(errorText(error))),
		[],
	);

	// How a send goes while Send's menu or a key submits it (`sendAs`); a press of Send steers.
	const picked = useRef<Behavior>(undefined);
	// What was sent while the session's process still starts, the last of it: it goes once the session is live.
	// `attached` are the pictures attached then, `ready` those with the ones still read.
	const early = useRef<{
		value: Message;
		how: Behavior | undefined;
		attached: readonly Picture[];
		ready: Promise<readonly Picture[]>;
	}>(undefined);
	const ownBash = useRef(false);
	const onSubmit = useCallback(
		(value: Message, details: ComposerSubmitDetails) => {
			const { props, pictures } = latest.current;
			const { session, conversation, state } = props;
			const text = toText(value).trim();
			const { activity } = state.session;
			const sending = sendingOf(text, pictures.list.length > 0, picked.current ?? "steer", activity);
			if (sending.kind === "nothing") return;
			if (!state.live) {
				early.current = { value, how: picked.current, attached: pictures.list, ready: pictures.ready() };
				return;
			}
			// One command of the person's at a time: the text stays.
			if (sending.kind === "bash" && (activity.bash !== undefined || ownBash.current))
				return setFailure(messages.bashRunning);
			if (details.event?.type === "click") {
				// A tap on Send closes a phone's keyboard. Pressed with a keyboard, Send turns disabled as the field
				// empties, so the focus goes back to the text.
				if (isTouch()) actions.current?.blur();
				else actions.current?.focus({ at: "end" });
			}
			actions.current?.clearHistory();
			draft.write(early.current === undefined ? NOTHING : addedSince(value, draft.read()));
			setFailure(undefined);
			if (text !== "") setSentHere((before) => [...before, text]);
			// A built-in command puts no message in the conversation: the reader stays where they are.
			if (sending.kind !== "command") props.onSend();
			switch (sending.kind) {
				case "command":
					// Its rejection, or what it throws at once, shows above the field.
					new Promise((resolve) => resolve(sending.command.run(sending.args, { session, conversation }))).catch(
						fail((why) => messages.commandFailed(sending.command.name, why)),
					);
					return;
				case "bash":
					ownBash.current = true;
					server
						.call("session.bash", {
							session,
							conversation,
							command: sending.command,
							excludeFromContext: sending.excludeFromContext,
						})
						.catch((error) => {
							if (!(error instanceof CallInterrupted)) return fail(messages.bashFailed)(error);
							// The answer comes only as the command ends: one that has started goes on without the connection.
							if (!latest.current.props.state.session.activity.bash) fail(messages.bashUnsure)(error);
						})
						.finally(() => {
							ownBash.current = false;
						});
					return;
				case "prompt":
					// A picture pasted a moment ago may still be read; one attached after an early send isn't part of it.
					(early.current?.ready ?? pictures.ready()).then((sent) => {
						for (const { id } of sent) pictures.remove(id);
						const images = sent.length === 0 ? undefined : imageInputs(sent);
						server
							.call("session.prompt", { session, conversation, text, images, behavior: sending.behavior })
							.catch((error) => {
								// Refused: back in front of what was written since, with the refusal's words. No focus taken:
								// the person may be writing elsewhere.
								write(withInFront(value, draft.read()), "never");
								pictures.restore(sent);
								setFailure(messages.notSent(errorText(error)));
							});
					});
			}
		},
		[server, draft, write, fail],
	);
	useEffect(() => {
		if (!state.live || early.current === undefined) return;
		const { value, how, attached } = early.current;
		const { list } = latest.current.pictures;
		// Not where its words or pictures were changed or taken away since: the person is still at it.
		if (
			toText(draft.read()).startsWith(toText(value).trimEnd()) &&
			attached.every((picture) => list.includes(picture))
		) {
			picked.current = how;
			onSubmit(value, { event: undefined });
			picked.current = undefined;
		}
		early.current = undefined;
	}, [state.live, onSubmit, draft]);
	// Elanor's `submit` calls `onSubmit` at once, or not at all.
	const sendAs = useCallback((how: Behavior) => {
		picked.current = how;
		try {
			actions.current?.submit();
		} finally {
			picked.current = undefined;
		}
	}, []);

	/** Queued messages back in front of the draft, steering first, a blank line between them. */
	const takeBack = useCallback(
		(texts: readonly string[]) => {
			if (texts.length > 0) write(withInFront([texts.join("\n\n")], draft.read()), "unless-touch");
		},
		[draft, write],
	);
	const stopping = stoppingOf(activity);
	const stop = useCallback(() => {
		const { session, conversation, state } = latest.current.props;
		const what = stoppingOf(state.session.activity);
		if (what === undefined) return;
		const stopped =
			what === "run"
				? // pi sends what is queued on unless it is taken out first: the host answers what it took.
					server
						.call("session.abort", { session, conversation })
						.then((queued) => takeBack([...queued.steering, ...queued.followUp]))
				: what === "bash"
					? server.call("session.abortBash", { session, conversation })
					: server.call("session.abortWork", { session, conversation, what });
		stopped.catch(fail(messages.notStopped));
	}, [server, takeBack, fail]);
	useCommand(Stop, stopping === undefined ? undefined : stop);

	const queued = state.session.queue.steering.length + state.session.queue.followUp.length;
	const dequeue = useCallback(() => {
		const { session, conversation } = latest.current.props;
		server
			.call("session.clearQueue", { session, conversation })
			// A queued message's pictures go: pi keeps only its text.
			.then((queue) => takeBack([...queue.steering, ...queue.followUp]))
			.catch(fail(messages.queueNotTaken));
	}, [server, takeBack, fail]);
	useCommand(Dequeue, queued === 0 ? undefined : dequeue);

	// An extension's text: a new one replaces the draft or goes in at the caret. Queued messages the host gives back
	// unasked go in front.
	const put = state.editor;
	useEffect(() => {
		if (put === undefined || putsTaken.get(draft) === put.seq) return;
		putsTaken.set(draft, put.seq);
		if (put.op === "set") write(put.text === "" ? NOTHING : [put.text], "unless-touch");
		else if (put.op === "front") takeBack([put.text]);
		else if (actions.current?.insert(put.text)) focusText();
	}, [put, draft, write, takeBack, focusText]);

	useImperativeHandle(
		props.ref,
		() => ({
			// As the person asked to edit: the focus on a touch screen too.
			insert: (text) => write(withInFront([text], draft.read()), "always"),
			replace: (text) => write(text === "" ? NOTHING : [text], "always"),
			offer: (text) => {
				if (toText(draft.read()).trim() !== "") return false;
				write([text], "unless-touch");
				return true;
			},
			takeBack,
			attach: (files) => actions.current?.attach([...files]),
			focus: focusText,
		}),
		[draft, write, takeBack, focusText],
	);

	const modelPicker = useRef<ModelPickerHandle>(null);
	const host = useMemo<FooterHost>(() => ({ fail: setFailure, focus: focusText, modelPicker }), [focusText]);
	const closeFailure = useCallback(() => {
		setFailure(undefined);
		focusText();
	}, [focusText]);
	const chooseModel = useMemo<NoticeAction>(
		() => ({ label: messages.chooseModel, run: () => modelPicker.current?.open() }),
		[],
	);

	const { entries, leafId } = state;
	// biome-ignore lint/correctness/useExhaustiveDependencies: the sent texts change with the entries and the leaf alone.
	const history = useMemo<readonly Message[]>(
		() => recallHistory(sentTexts(state), sentHere).map((text) => [text]),
		[entries, leafId, sentHere],
	);
	const commands = useMemo<CommandSource>(
		() => ({ session, conversation, commands: state.session.commands }),
		[session, conversation, state.session.commands],
	);
	const attached = pictures.list.length > 0;
	// pi's placeholder for no model is a model whose provider is "unknown".
	const noModel = state.live && (model === undefined || model.provider === "unknown");
	// A failure a sign-in mends says so in the page's words and offers it; with nobody signed in, so does "no model".
	const offered = useModels();
	const openSignIn = useSignInLink();
	const signIn = (provider?: string): NoticeAction => ({ label: messages.signIn, run: () => openSignIn(provider) });
	const signedIn = offered.kind !== "ready" || offered.models.some((each) => each.available);
	const offer = failure === undefined ? undefined : signInOffer(failure);
	const provider =
		offer?.provider === undefined || offered.kind !== "ready"
			? offer?.provider
			: (offered.providerNames.get(offer.provider) ?? offer.provider);
	const failureText =
		offer === undefined
			? failure
			: (offerText(offer, provider) ?? `${signedIn ? messages.noModelChosen : messages.noProviderSignedIn}.`);
	const failureAction =
		offer === undefined ? undefined : offer.provider === undefined && signedIn ? chooseModel : signIn(offer.provider);
	const field = useMemo(
		() => (
			<Field>
				<MessagePrompt history={history} placeholder={props.placeholder} sendAs={sendAs} />
				<Composer.Controls className={styles.controls}>
					<Composer.Attach
						accept={ACCEPT}
						aria-label={messages.attach}
						className={styles.attach}
						data-composer-attach=""
					/>
					<SendOrStop
						attached={attached}
						blocked={!state.live}
						menu={activity.running}
						sendAs={sendAs}
						stop={stopping === undefined ? undefined : stop}
					/>
				</Composer.Controls>
			</Field>
		),
		[history, props.placeholder, sendAs, attached, state.live, activity.running, stopping, stop],
	);
	return (
		<ComposerRoot
			actions={actions}
			behindRequest={behindRequest}
			draft={draft}
			historyKey={`${session} ${conversation}`}
			onAttach={pictures.add}
			onSubmit={onSubmit}
		>
			<Composer.Panel
				className={styles.panel}
				data-composer=""
				data-keyboard-up={keyboardUp ? "" : undefined}
				onKeyDown={(event) => {
					// An open list at the caret takes Escape first (it is handled on bubbling), and says so on the native event
					// alone: React's copied `defaultPrevented` before. An input method's Escape is its own.
					const native = event.nativeEvent;
					if (!isKeyOf(Stop, event) || isImeKey(native) || native.defaultPrevented) return;
					// A popup of the footer (the model's list) is the panel's child to React alone: its Escape closes it.
					if (!event.currentTarget.contains(event.target as Node)) return;
					if (stopping !== undefined) {
						event.preventDefault();
						stop();
					} else if (bashMode(actions.current?.getValue() ?? NOTHING)) {
						event.preventDefault();
						draft.write(NOTHING);
					} else if (toText(actions.current?.getValue() ?? NOTHING).trim() === "") {
						emptyEscape.current?.();
					}
				}}
			>
				{/* A press on a notice's ×, its action or a chip's Remove keeps the focus in the text: a phone's keyboard
				    stays up, and nothing moves under the tap. */}
				<Composer.Header className={styles.notices} onMouseDown={keepFocusOnControls}>
					<Widgets placement="aboveEditor" widgets={state.session.ui.widgets} />
					{!noModel ? null : signedIn ? (
						<FieldNotice action={chooseModel} semantic="warning" text={messages.noModelChosen} />
					) : (
						<FieldNotice action={signIn()} semantic="warning" text={messages.noProviderSignedIn} />
					)}
					{attached && model?.images === false ? (
						<FieldNotice semantic="warning" text={messages.cantReadPictures(model.name)} />
					) : null}
					{failureText === undefined ? null : (
						<FieldNotice action={failureAction} onClose={closeFailure} semantic="negative" text={failureText} />
					)}
					<PictureStrip onRemove={pictures.remove} pictures={pictures.list} />
				</Composer.Header>
				{field}
				<Composer.Footer className={footerStyles.footer} data-composer-footer="">
					<FooterHostContext value={host}>
						<ComposerFooter conversation={conversation} session={session} state={state} />
					</FooterHostContext>
				</Composer.Footer>
				<Widgets placement="belowEditor" widgets={state.session.ui.widgets} />
			</Composer.Panel>
			<MessageSuggestions commands={commands} cwd={state.cwd} />
		</ComposerRoot>
	);
}
