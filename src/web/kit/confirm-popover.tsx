// From Pi Roam (apps/roam/plugins/things/confirm-popover.tsx), with the act a plain promise and the open state the
// popover's own.
//
// `ConfirmPopover`: a row's act asked in place. A popover from the row's act button at every width, beside it at its
// start, the focus kept in it, Cancel focused as it opens, the act in the danger colour. While the act is out only
// its outcome closes it: Escape, a press outside and Cancel wait. Refused, it says why and stays open; done, it
// closes. Each opening asks afresh.

import { Button } from "@earendil-works/elanor-react";
import { type ReactElement, type ReactNode, useRef, useState } from "react";
import { errorText } from "../notices/notices.ts";
import styles from "./confirm-popover.module.css";
import { ErrorLine } from "./error-line.tsx";
import { messages } from "./messages.ts";
import { Popover } from "./overlays.ts";

/** What a confirmation asks: its words, and the act a yes runs. */
export interface ConfirmProps {
	/** The question, the thing's name in curly quotes: Delete “Notes”? */
	title: string;
	/** What happens, in a sentence. */
	text: ReactNode;
	/** The act's button: "Delete". */
	act: string;
	/** Runs the act; a rejection shows in the popover, which stays open. */
	onConfirm: () => Promise<unknown>;
}

/** A row's act asked in place (see the file's head): `trigger` is the row's act button, or `open` with an `anchor`. */
export function ConfirmPopover({
	trigger,
	open,
	onOpenChange,
	anchor,
	...question
}: ConfirmProps & {
	trigger?: ReactElement;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	/** Where the popover stands when it has no trigger: the row whose menu asked. */
	anchor?: Element | null;
}) {
	const [own, setOwn] = useState(false);
	const shown = open ?? own;
	const running = useRef(false);
	const change = (next: boolean) => {
		// Closed, it says so once more when the focus goes on elsewhere before it is off the page.
		if (next === shown || (!next && running.current)) return;
		setOwn(next);
		onOpenChange?.(next);
	};
	const cancel = useRef<HTMLButtonElement>(null);
	return (
		<Popover.Root modal="trap-focus" onOpenChange={change} open={shown}>
			{trigger === undefined ? null : <Popover.Trigger render={trigger} />}
			<Popover.Portal>
				<Popover.Positioner anchor={anchor} side="inline-start" sideOffset={4}>
					<Popover.Popup className={styles.popup} data-confirm-popover="" initialFocus={cancel}>
						{shown ? (
							<Question {...question} cancel={cancel} close={() => change(false)} running={running} />
						) : null}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

/** One opening's question: its title, what happens, a refusal, Cancel and the act. */
function Question({
	title,
	text,
	act,
	onConfirm,
	cancel,
	running,
	close,
}: ConfirmProps & {
	cancel: React.RefObject<HTMLButtonElement | null>;
	running: React.RefObject<boolean>;
	close: () => void;
}) {
	const [pending, setPending] = useState(false);
	const [refused, setRefused] = useState<string>();
	const go = async () => {
		if (running.current) return;
		running.current = true;
		setPending(true);
		setRefused(undefined);
		try {
			await onConfirm();
		} catch (error) {
			running.current = false;
			setPending(false);
			setRefused(errorText(error));
			return;
		}
		running.current = false;
		close();
	};
	return (
		<>
			<Popover.Title className={styles.title}>{title}</Popover.Title>
			<Popover.Description>{text}</Popover.Description>
			<ErrorLine text={refused} />
			<div className={styles.buttons}>
				<Popover.Close
					render={<Button data-confirm-cancel="" disabled={pending} hierarchy="secondary" ref={cancel} />}
				>
					{messages.cancel}
				</Popover.Close>
				<Button data-confirm-go="" onClick={go} pending={pending} semantic="negative">
					{act}
				</Button>
			</div>
		</>
	);
}
