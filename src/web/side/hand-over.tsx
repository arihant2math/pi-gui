// Hand over…: the side chat's thread given to the main conversation, asked in place. A popover from the button with
// what Pi should do with it, optional, and the two ways to send: the chat as it is, or a summary of it. While one is
// out only its outcome closes the popover; refused, it says why and stays open.

import { Button, TextArea } from "@earendil-works/elanor-react";
import { useRef, useState } from "react";
import { ErrorLine, Popover } from "../kit/index.ts";
import { errorText } from "../notices/notices.ts";
import styles from "./hand-over.module.css";
import { messages } from "./messages.ts";

/**
 * The Hand over… button and its popover; `onHandOver` sends, and its rejection shows in the popover. `waits`: the
 * main conversation is at work.
 */
export function HandOver({
	waits,
	onHandOver,
}: {
	waits: boolean;
	onHandOver(instructions: string, summarize: boolean): Promise<unknown>;
}) {
	const [open, setOpen] = useState(false);
	const [instructions, setInstructions] = useState("");
	// Which of the two is out: the chat, or a summary of it.
	const [sending, setSending] = useState<"chat" | "summary">();
	const [refused, setRefused] = useState<string>();
	const running = useRef(false);
	const send = async (summarize: boolean) => {
		if (running.current) return;
		running.current = true;
		setSending(summarize ? "summary" : "chat");
		setRefused(undefined);
		try {
			await onHandOver(instructions, summarize);
			setInstructions("");
			setOpen(false);
		} catch (error) {
			setRefused(errorText(error));
		} finally {
			running.current = false;
			setSending(undefined);
		}
	};
	return (
		<Popover.Root
			modal="trap-focus"
			onOpenChange={(next) => {
				if (next || !running.current) setOpen(next);
			}}
			open={open}
		>
			<Popover.Trigger render={<Button data-side-hand-over="" density="compact" hierarchy="tertiary" />}>
				{messages.handOver}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="end" sideOffset={4}>
					<Popover.Popup className={styles.popup} data-side-hand-over-popup="">
						<Popover.Title>{messages.handOverTitle}</Popover.Title>
						<Popover.Description>{messages.handOverText(waits)}</Popover.Description>
						<TextArea
							aria-label={messages.instructions}
							className={styles.instructions}
							disabled={sending !== undefined}
							onValueChange={setInstructions}
							placeholder={messages.instructionsPlaceholder}
							rows={2}
							value={instructions}
						/>
						<ErrorLine text={refused} />
						<div className={styles.buttons}>
							<Button
								data-side-send="summary"
								disabled={sending === "chat"}
								hierarchy="secondary"
								onClick={() => void send(true)}
								pending={sending === "summary"}
							>
								{messages.sendSummary}
							</Button>
							<Button
								data-side-send="chat"
								disabled={sending === "summary"}
								onClick={() => void send(false)}
								pending={sending === "chat"}
							>
								{messages.sendChat}
							</Button>
						</div>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
