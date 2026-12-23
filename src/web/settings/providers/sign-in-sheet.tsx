// The sign-in sheet over the Providers section: the ways a provider signs in, then the sign-in itself as the server
// relays it. A page to sign in on (opened in a new tab as it came; here to open again and to copy), a code to enter
// there, what the provider says, what goes on, and the question that waits: a text, a secret (masked), or a choice.
// A question pi stops asking goes by itself. Then where the sign-in is stored, or why it failed, in place.

import { OpenInNewIcon } from "@earendil-works/elanor-icons-react/open-in-new";
import { Button, ButtonLink, CopyButton, Form, Input } from "@earendil-works/elanor-react";
import { useEffect, useId, useRef, useState } from "react";
import type { UiRequest } from "../../../protocol/session.ts";
import { ErrorLine } from "../../kit/error-line.tsx";
import { Sheet } from "../sheet.tsx";
import { messages } from "./messages.ts";
import type { SignIn } from "./sign-in.ts";
import styles from "./sign-in-sheet.module.css";
import type { SignInControl, SignInState } from "./use-sign-in.ts";

/** How many of the lines about what goes on stay in sight. */
const PROGRESS_SHOWN = 3;

/** The sheet of the section's sign-in; nothing while none is open. `authFile` is where pi stores sign-ins. */
export function SignInSheet({ control, authFile }: { control: SignInControl; authFile: string | undefined }) {
	const { state } = control;
	const steps = useRef<HTMLDivElement>(null);
	const flow = state?.flow;
	// What the sheet shows now, as far as the focus cares: a step that left takes the focused control with it.
	const shown = [flow?.phase, flow?.prompts[0]?.id, flow?.page?.url, flow?.device?.code].join(" ");
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when what is shown changes.
	useEffect(() => {
		// The focus stays in the steps: on a field that just came, else on the steps themselves, never on the frame.
		if (steps.current !== null && !steps.current.contains(document.activeElement)) steps.current.focus();
	}, [shown]);
	if (state === undefined) return null;
	return (
		<Sheet onClose={control.close} open title={messages.signInTo(state.provider.name)}>
			<div className={styles.steps} data-sign-in={flow?.phase ?? "choose"} ref={steps} tabIndex={-1}>
				<Steps authFile={authFile} control={control} state={state} />
			</div>
		</Sheet>
	);
}

function Steps({
	state,
	control,
	authFile,
}: {
	state: SignInState;
	control: SignInControl;
	authFile: string | undefined;
}) {
	const { provider, method, flow } = state;
	if (flow === undefined) {
		const account =
			provider.accountLabel ?? (provider.subscription ? messages.withSubscription : messages.withAccount);
		return (
			<div className={styles.choices}>
				{provider.methods.map((each) => (
					<Button hierarchy="secondary" key={each} onClick={() => control.start(provider, each)}>
						{each === "oauth" ? account : messages.withKey}
					</Button>
				))}
			</div>
		);
	}
	if (flow.phase === "done")
		return (
			<>
				<div className={styles.step}>
					<p>{method === "api_key" ? messages.keySaved(provider.name) : messages.signedInTo(provider.name)}</p>
					{authFile === undefined ? null : <p className={styles.muted}>{messages.storedIn(authFile)}</p>}
					{flow.model === undefined ? null : <p>{messages.madeDefault(flow.model.name)}</p>}
				</div>
				<div className={styles.actions}>
					<Button onClick={control.close}>{messages.done}</Button>
				</div>
			</>
		);
	if (flow.phase === "failed")
		return (
			<>
				<ErrorLine text={messages.failed(flow.error ?? "")} />
				<div className={styles.actions}>
					<Button hierarchy="tertiary" onClick={control.close}>
						{messages.cancel}
					</Button>
					{method === undefined ? null : (
						<Button onClick={() => control.start(provider, method)}>{messages.tryAgain}</Button>
					)}
				</div>
			</>
		);
	return <Going control={control} flow={flow} pageOpened={state.pageOpened} />;
}

/** A sign-in going on: what it has shown so far, the question that waits, and Cancel. */
function Going({ flow, control, pageOpened }: { flow: SignIn; control: SignInControl; pageOpened: boolean }) {
	const [prompt] = flow.prompts;
	const quiet = flow.page === undefined && flow.device === undefined && prompt === undefined;
	// With nothing else to show, what is waited for: the provider's first step, or its word on what was answered.
	const waiting = !quiet ? "" : flow.answered ? messages.signingIn : messages.starting;
	const progress = flow.progress.length === 0 ? waiting : flow.progress.slice(-PROGRESS_SHOWN).join("\n");
	// A field's own row of buttons holds Cancel; without a field Cancel stands alone.
	const field = prompt?.kind === "input";
	return (
		<>
			{flow.page === undefined ? null : (
				<div className={styles.step} data-sign-in-step="page">
					<p>{pageOpened ? messages.pageOpened : messages.pageToOpen}</p>
					{flow.page.instructions === undefined ? null : <p className={styles.muted}>{flow.page.instructions}</p>}
					<div className={styles.row}>
						<Outside href={flow.page.url}>{pageOpened ? messages.openAgain : messages.openPage}</Outside>
						<CopyButton hierarchy="tertiary" value={flow.page.url}>
							{messages.copyLink}
						</CopyButton>
					</div>
				</div>
			)}
			{flow.device === undefined ? null : (
				<div className={styles.step} data-sign-in-step="code">
					<p>{messages.enterCode}</p>
					<div className={styles.row}>
						<output className={styles.code}>{flow.device.code}</output>
						<CopyButton hierarchy="tertiary" value={flow.device.code}>
							{messages.copyCode}
						</CopyButton>
					</div>
					<Outside href={flow.device.url}>{messages.openSignInPage}</Outside>
				</div>
			)}
			{flow.notes.map((note, at) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: notes only ever join the end.
				<div className={styles.step} data-sign-in-step="note" key={at}>
					<p className={styles.muted}>{note.message}</p>
					{note.links.map((link) => (
						<Outside href={link.url} key={link.url}>
							{link.label}
						</Outside>
					))}
				</div>
			))}
			<p aria-live="polite" className={styles.muted} data-sign-in-step="progress" hidden={progress === ""}>
				{progress}
			</p>
			{prompt === undefined ? null : (
				// Keyed by the question: each starts with an empty field.
				<Question
					key={prompt.id}
					onAnswer={(value) => control.answer(prompt.id, value)}
					onCancel={control.close}
					prompt={prompt}
				/>
			)}
			{field ? null : (
				<div className={styles.actions}>
					<Button hierarchy="tertiary" onClick={control.close}>
						{messages.cancel}
					</Button>
				</div>
			)}
		</>
	);
}

/** A link to a page outside the app, in a new tab. */
function Outside({ href, children }: { href: string; children: string }) {
	return (
		<ButtonLink
			density="compact"
			hierarchy="secondary"
			href={href}
			iconEnd={<OpenInNewIcon />}
			rel="noopener noreferrer"
			target="_blank"
		>
			{children}
		</ButtonLink>
	);
}

/** The question a sign-in waits on: a choice as buttons, a text as a field (masked where it is a secret). */
function Question({
	prompt,
	onAnswer,
	onCancel,
}: {
	prompt: UiRequest;
	onAnswer: (value: string) => void;
	onCancel: () => void;
}) {
	const id = useId();
	const [text, setText] = useState("");
	if (prompt.kind === "select")
		return (
			<div className={styles.form} data-sign-in-step="choice">
				<p className={styles.muted}>{prompt.title}</p>
				<div className={styles.choices}>
					{prompt.options.map((option) => (
						<Button hierarchy="secondary" key={option} onClick={() => onAnswer(option)}>
							{option}
						</Button>
					))}
				</div>
			</div>
		);
	// A sign-in asks nothing else.
	if (prompt.kind !== "input") return null;
	return (
		<Form
			className={styles.form}
			data-sign-in-step={prompt.secret ? "secret" : "text"}
			onFormSubmit={() => {
				if (text !== "") onAnswer(text);
			}}
		>
			<label htmlFor={id}>{prompt.title}</label>
			<Input
				autoCapitalize="none"
				autoComplete="off"
				autoFocus
				id={id}
				onValueChange={setText}
				placeholder={prompt.placeholder}
				spellCheck={false}
				type={prompt.secret ? "password" : "text"}
				value={text}
			/>
			<div className={styles.actions}>
				<Button hierarchy="tertiary" onClick={onCancel}>
					{messages.cancel}
				</Button>
				<Button disabled={text === ""} type="submit">
					{messages.continue}
				</Button>
			</div>
		</Form>
	);
}
