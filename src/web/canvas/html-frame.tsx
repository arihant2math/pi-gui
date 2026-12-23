// An `html` canvas: the agent's page in a sandboxed frame (`frame-page.ts` says what it can't reach), filling its
// pane. What the page sends with `pi.send` goes to the agent; a link it presses opens in a tab; the window's look is
// posted to it again when the scheme changes. The frame shows only the agent's page: one that goes to another
// address is taken away, with a way to show the page again.

import { Button, Text } from "@earendil-works/elanor-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./canvas-pane.module.css";
import { FRAME_SANDBOX, type FrameMessage, framePage, type Look } from "./frame-page.ts";
import { followLook, readLook } from "./look.ts";
import { messages } from "./messages.ts";

/** Posts the window's look to a frame. Its origin is its own, so none can be named; the look is no secret. */
function postLook(frame: HTMLIFrameElement | null, look: Look): void {
	frame?.contentWindow?.postMessage({ piGui: "look", look }, "*");
}

/** How long a loaded frame has to say that it shows the agent's page. */
const ANSWER_MS = 2000;

/** The frame of the page `html`, titled `title` for those who listen; `onSend` and `onOpen` take what it asks. */
export function HtmlFrame({
	html,
	title,
	onSend,
	onOpen,
}: {
	html: string;
	title: string;
	onSend(value: unknown): void;
	onOpen(url: string): void;
}) {
	const frame = useRef<HTMLIFrameElement>(null);
	const [page, setPage] = useState<string>();
	// The frame loaded a document that isn't the agent's page: the page went to another address.
	const [left, setLeft] = useState(false);
	const unanswered = useRef<ReturnType<typeof setTimeout>>(undefined);
	// Another page starts the frame over.
	useLayoutEffect(() => {
		setPage(framePage(html, readLook()));
		setLeft(false);
		const stop = followLook((look) => postLook(frame.current, look));
		return () => {
			stop();
			clearTimeout(unanswered.current);
		};
	}, [html]);
	useEffect(() => {
		const heard = (event: MessageEvent<Partial<FrameMessage> | null>) => {
			if (event.source !== frame.current?.contentWindow || event.source === null) return;
			const message = event.data;
			if (message?.piGui === "here") clearTimeout(unanswered.current);
			else if (message?.piGui === "send") onSend(message.value);
			else if (message?.piGui === "open" && typeof message.url === "string") onOpen(message.url);
		};
		window.addEventListener("message", heard);
		return () => window.removeEventListener("message", heard);
	}, [onSend, onOpen]);
	if (left) {
		return (
			<div className={styles.words}>
				<Text role="alert">{messages.leftPage}</Text>
				<Button density="compact" hierarchy="secondary" onClick={() => setLeft(false)}>
					{messages.showAgain}
				</Button>
			</div>
		);
	}
	if (page === undefined) return null;
	// Whatever the frame loads is asked whether it is the agent's page: only that page's bridge answers.
	const loaded = () => {
		postLook(frame.current, readLook());
		clearTimeout(unanswered.current);
		unanswered.current = setTimeout(() => setLeft(true), ANSWER_MS);
	};
	return (
		<iframe
			className={styles.frame}
			data-canvas-frame=""
			onLoad={loaded}
			ref={frame}
			referrerPolicy="no-referrer"
			sandbox={FRAME_SANDBOX}
			srcDoc={page}
			title={title}
		/>
	);
}
