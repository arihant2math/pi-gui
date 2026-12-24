// An `html` canvas: the agent's page in a sandboxed frame (`frame-page.ts` says what it can't reach), filling its
// pane. The frame loads a page of its own (public/canvas-frame.html) and is posted the agent's page to write there.
// What the page sends with `pi.send` goes to the agent; a link it presses opens in a tab; the window's look is
// posted to it again when the scheme changes. The frame shows only the agent's page: whatever it loads stays unseen
// until that page's bridge answers, and one that went to another address is taken away, with a way to show the
// page again.

import { Button, Text } from "@earendil-works/elanor-react";
import { useEffect, useRef, useState } from "react";
import { webAddress } from "../kit/open-outside.ts";
import styles from "./canvas-pane.module.css";
import { FRAME_SANDBOX, type FrameMessage, framePage, type Look } from "./frame-page.ts";
import { followLook, readLook } from "./look.ts";
import { messages } from "./messages.ts";

/** Posts to a frame. Its origin is its own, so none can be named; neither the page nor the look is a secret. */
function post(
	frame: HTMLIFrameElement | null,
	message: { piGui: "page"; page: string } | { piGui: "look"; look: Look },
) {
	frame?.contentWindow?.postMessage(message, "*");
}

/** How long a loaded frame has to say that it shows the agent's page. */
const ANSWER_MS = 2000;

interface Props {
	html: string;
	title: string;
	onSend(value: unknown): void;
	onOpen(url: string): void;
}

/** The frame of the page `html`, titled `title` for those who listen; `onSend` and `onOpen` take what it asks. */
export function HtmlFrame(props: Props) {
	// Another page starts the frame over.
	return <Frame key={props.html} {...props} />;
}

function Frame({ html, title, onSend, onOpen }: Props) {
	const frame = useRef<HTMLIFrameElement>(null);
	/**
	 * The frame's window that was posted the agent's page: a window's first load is the frame's own page, any later one
	 * isn't. The window, not the element: a page that goes elsewhere keeps its window, while an element moved in the
	 * document (its pane at another place) starts over with a new one.
	 */
	const fed = useRef<Window>(null);
	// Whether the document the frame loaded last said that it is the agent's page.
	const [answered, setAnswered] = useState(false);
	// The frame loaded a document that isn't the agent's page: the page went to another address.
	const [left, setLeft] = useState(false);
	const unanswered = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => {
		const stop = followLook((look) => post(frame.current, { piGui: "look", look }));
		return () => {
			stop();
			clearTimeout(unanswered.current);
		};
	}, []);
	useEffect(() => {
		const heard = (event: MessageEvent<Partial<FrameMessage> | null>) => {
			if (event.source !== frame.current?.contentWindow || event.source === null) return;
			const message = event.data;
			if (message?.piGui === "here") {
				clearTimeout(unanswered.current);
				setAnswered(true);
			} else if (message?.piGui === "send") onSend(message.value);
			else if (message?.piGui === "open" && typeof message.url === "string") {
				// The frame's page may post anything: only a web address leaves it.
				const address = webAddress(message.url);
				if (address !== undefined) onOpen(address);
			}
		};
		window.addEventListener("message", heard);
		return () => window.removeEventListener("message", heard);
	}, [onSend, onOpen]);
	if (left) {
		return (
			<div className={styles.words}>
				<Text role="alert">{messages.leftPage}</Text>
				<Button
					density="compact"
					hierarchy="secondary"
					onClick={() => {
						setLeft(false);
						setAnswered(false);
					}}
				>
					{messages.showAgain}
				</Button>
			</div>
		);
	}
	// Whatever the frame loads is asked whether it is the agent's page: only that page's bridge answers.
	const loaded = () => {
		setAnswered(false);
		const shown = frame.current?.contentWindow ?? null;
		if (fed.current !== shown) {
			fed.current = shown;
			post(frame.current, { piGui: "page", page: framePage(html, readLook()) });
		} else post(frame.current, { piGui: "look", look: readLook() });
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
			src="/canvas-frame.html"
			style={answered ? undefined : { visibility: "hidden" }}
			title={title}
		/>
	);
}
