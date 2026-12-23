// The Canvas pane: one canvas the agent showed, filling its pane, by its kind: a page in a sandboxed frame, a
// document as Markdown, code and a patch as the conversation draws them, a picture. One pane per canvas, named by the
// canvas's title; closing the pane hides the canvas, and the "+" of the grid lists the session's canvases. A pane
// whose canvas the agent removed closes.

import { PreviewIcon } from "@earendil-works/elanor-icons-react/preview";
import { Text } from "@earendil-works/elanor-react";
import { useCallback, useEffect } from "react";
import type { Canvas } from "../../protocol/session.ts";
import { AnswerMarkdown } from "../conversation/transcript/answer-markdown.tsx";
import { codeLanguage } from "../kit/code/code-language.ts";
import { errorText, notify } from "../notices/notices.ts";
import { definePane, type PaneProps, usePanes } from "../panes/panes.ts";
import { useServer } from "../transport/server.ts";
import styles from "./canvas-pane.module.css";
import { CodeView } from "./code-view.tsx";
import { DiffView } from "./diff-view.tsx";
import { HtmlFrame } from "./html-frame.tsx";
import { messages } from "./messages.ts";
import { openTab } from "./open-tab.ts";
import { PictureView } from "./picture-view.tsx";
import { useCanvases, useCanvasTargets } from "./use-canvases.ts";

/** The pane of the canvas `target` names in `session`; it closes once the agent removed its canvas. */
function CanvasPane({ session, target }: PaneProps) {
	const canvases = useCanvases(session);
	const canvas = canvases?.find((each) => each.id === target);
	const gone = canvases !== undefined && canvas === undefined;
	const { close } = usePanes();
	useEffect(() => {
		if (gone) close("canvas", target);
	}, [gone, close, target]);
	// A short wait draws nothing; assistive technology is told what is coming.
	if (canvases === undefined) return <output aria-busy="true" aria-label={messages.loading} />;
	return <CanvasView canvas={canvas} session={session} />;
}

/** `canvas` as its pane shows it; the words for a canvas that is gone, or whose file gave nothing. */
export function CanvasView({ canvas, session }: { canvas: Canvas | undefined; session: string }) {
	if (canvas === undefined) return <Words>{messages.removed}</Words>;
	if (canvas.error !== undefined) return <Words alert>{canvas.error}</Words>;
	switch (canvas.kind) {
		case "html":
			return <Page canvas={canvas} session={session} />;
		case "markdown":
			return (
				<article className={styles.document} data-canvas-document="">
					<AnswerMarkdown text={canvas.content} />
				</article>
			);
		case "code": {
			const language = canvas.language ?? (canvas.path === undefined ? undefined : codeLanguage(canvas.path));
			return <CodeView code={canvas.content} language={language} marked={canvas.line} />;
		}
		case "diff":
			return <DiffView patch={canvas.content} />;
		case "image":
			return <PictureView id={canvas.id} session={session} title={canvas.title} updatedAt={canvas.updatedAt} />;
	}
}

function Words({ children, alert }: { children: string; alert?: boolean }) {
	return (
		<div className={styles.words}>
			<Text className={alert ? undefined : styles.quiet} role={alert ? "alert" : undefined}>
				{children}
			</Text>
		</div>
	);
}

/** An `html` canvas's frame, what its page sends going to the agent. */
function Page({ canvas, session }: { canvas: Canvas; session: string }) {
	const server = useServer();
	const { id } = canvas;
	const send = useCallback(
		(value: unknown) => {
			server
				.call("session.canvasEvent", { session, id, value })
				.catch((error: unknown) => notify("error", messages.couldntSend(errorText(error))));
		},
		[server, session, id],
	);
	return <HtmlFrame html={canvas.content} onOpen={openTab} onSend={send} title={canvas.title} />;
}

definePane({
	kind: "canvas",
	title: messages.canvas,
	icon: PreviewIcon,
	component: CanvasPane,
	// A page's state lives in its frame: hidden behind another tab, it stays as the person left it.
	keepMounted: true,
	useTargets: useCanvasTargets,
});
