// A `code` canvas: the text with its lines numbered, colored in its language where it shows (the conversation's code
// lines), one line marked and brought into view when the canvas names one. A long line wraps, as in the transcript.

import { type CSSProperties, type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type ShownLines, useLineColors } from "../kit/code/code-colors.ts";
import { CodeLines } from "../kit/code/code-lines.ts";
import styles from "./canvas-pane.module.css";

/** `code` in `language`, line `marked` (from 1) marked and in view. */
export function CodeView({
	code,
	language,
	marked,
}: {
	code: string;
	language: string | undefined;
	marked: number | undefined;
}) {
	const root = useRef<HTMLPreElement>(null);
	const [shown, setShown] = useState<ShownLines>();
	const lines = useMemo(() => code.replace(/\n$/, "").split("\n"), [code]);
	const colors = useLineColors(code, lines, language, shown);
	const line = useCallback(
		(index: number, content: ReactNode) => (
			<span className={styles.line} data-line={index + 1} data-marked={index + 1 === marked ? "" : undefined}>
				{content}
			</span>
		),
		[marked],
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: other code with the same line marked is another place to go to.
	useLayoutEffect(() => {
		const scroller = root.current?.parentElement;
		if (marked === undefined || !scroller) return;
		// Looked up each time: a line taking its colors is another element.
		const reveal = () => root.current?.querySelector("[data-marked]")?.scrollIntoView({ block: "center" });
		reveal();
		// The first code on a page is laid out before its web font is in: with it the lines above wrap otherwise, and the
		// line moves away. Once it is in, go there again, unless the person scrolled meanwhile (a text grown shorter may
		// have clamped the scroll by itself).
		const top = scroller.scrollTop;
		let current = true;
		void document.fonts.ready.then(() => {
			const end = scroller.scrollHeight - scroller.clientHeight;
			if (current && Math.abs(scroller.scrollTop - Math.min(top, end)) <= 1) reveal();
		});
		return () => {
			current = false;
		};
	}, [marked, code]);
	const digits = { "--canvas-digits": String(lines.length).length } as CSSProperties;
	return (
		<pre className={styles.code} data-canvas-code="" ref={root} style={digits}>
			<code>
				<CodeLines colors={colors} line={line} lines={lines} onShown={setShown} />
			</code>
		</pre>
	);
}
