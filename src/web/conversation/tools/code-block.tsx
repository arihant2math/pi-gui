// A labelled code block in a tool's step (a command's terminal, an edit's changes, a write's content, an error).
// A long line wraps at every width (`code-block.module.css`): nothing scrolls sideways, on a phone neither, unless
// the person turned wrapping off (app/appearance.ts). A closed block draws only its first or last lines (a 2,000-line
// diff draws 12), and is no higher than as many unwrapped ones (minified JSON is one line of a thousand rows).
// From Pi Roam's plugins/tools/code-block.tsx, without its links to files (plain code is plain, a diff's numbers are
// text).

import { ExpandLessIcon } from "@earendil-works/elanor-icons-react/expand-less";
import { ExpandMoreIcon } from "@earendil-works/elanor-icons-react/expand-more";
import { Button, CodeSnippet, CopyButton } from "@earendil-works/elanor-react";
import { type RefObject, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CodeText } from "../../kit/code/code-lines.ts";
import styles from "./code-block.module.css";
import { type DiffForm, DiffLines } from "./diff-lines.tsx";
import { messages } from "./messages.ts";

/** What a block shows: its label and code, and how it is cut. */
export type CodeBlockProps = {
	readonly label: string;
	readonly code: string;
	/** The language the code is in (a diff's: its file's), colored where it shows; left out: plain. */
	readonly language?: string;
	/** A diff, its lines in this form: each marked as added, removed, a hunk's head or context. */
	readonly diff?: DiffForm;
	/** A failure's error: marked in the negative colour. */
	readonly error?: boolean;
	/** Which end of the code a cut keeps. */
	readonly keep: "start" | "end";
	/** A command's prompt line, above the code and never cut (`$ npm test`), colored as a shell's. */
	readonly prompt?: string;
	/** What Copy copies, when not the code (a command and its output). */
	readonly copy?: string;
};

/** The language a prompt line is colored in: a command is a shell's. */
const SHELL = "bash";

/** The lines a closed block shows at most (a wrapped one counts by its rows): a command's last ten, else twelve. */
const SHOWN = { start: 12, end: 10 } as const;

/** `props`' block. */
export function CodeBlock(props: CodeBlockProps) {
	const { label, code, language, diff, error, keep, prompt, copy } = props;
	const lines = useMemo(() => linesOf(code), [code]);
	const [open, setOpen] = useState(false);
	const shown = SHOWN[keep];
	const drawn = useMemo(
		() => (open ? lines : keep === "start" ? lines.slice(0, shown) : lines.slice(-shown)),
		[open, lines, keep, shown],
	);
	const drawnCode = useMemo(() => drawn.join("\n"), [drawn]);
	const rows = useRef<HTMLSpanElement>(null);
	const higher = useHigherThan(rows, shown);
	const cut = lines.length > shown || higher;
	return (
		<section
			className={styles.section}
			data-tools-code={keep}
			data-tools-code-error={error === true ? "" : undefined}
		>
			<span className={styles.head}>
				<span className={styles.label}>{label}</span>
				<CopyButton value={copy ?? code} aria-label={messages.copy} density="compact" />
			</span>
			<CodeSnippet
				className={styles.snippet}
				data-language={diff === undefined ? language : "diff"}
				data-keep={keep}
				data-tools-code-state={open ? "open" : cut ? "cut" : "whole"}
			>
				{prompt === undefined ? null : (
					<span className={styles.prompt} data-tools-code-prompt="">
						<span className={styles.sign} aria-hidden="true">
							{"$ "}
						</span>
						<CodeText code={prompt} language={SHELL} />
					</span>
				)}
				<span className={styles.lines} data-tools-code-lines="">
					<span ref={rows} className={styles.rows}>
						{diff === undefined ? (
							<CodeText code={drawnCode} language={language} />
						) : (
							<DiffLines lines={drawn} form={diff} language={language} />
						)}
					</span>
				</span>
			</CodeSnippet>
			{cut ? (
				<Button
					className={styles.toggle}
					hierarchy="tertiary"
					density="compact"
					iconEnd={open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
					aria-expanded={open}
					onClick={() => setOpen(!open)}
				>
					{open
						? lines.length <= shown
							? messages.showLess
							: keep === "end"
								? messages.showLastLines(shown)
								: messages.showFirstLines(shown)
						: messages.showAllLines(lines.length)}
				</Button>
			) : null}
		</section>
	);
}

/** Whether the code in `inside` is higher than `count` lines of it, wrapped as it is now. */
function useHigherThan(inside: RefObject<HTMLElement | null>, count: number): boolean {
	const [higher, setHigher] = useState(false);
	useLayoutEffect(() => {
		const element = inside.current;
		if (element === null) return;
		// Half a line more, as a line's height is rounded where it is drawn.
		const measure = () =>
			setHigher(element.offsetHeight > (count + 0.5) * Number.parseFloat(getComputedStyle(element).lineHeight));
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [inside, count]);
	return higher;
}

/**
 * A text's lines: a final line break ends the last line and starts none, every other one is kept (empty lines, a
 * line's trailing spaces); no lines for no text.
 */
function linesOf(text: string): readonly string[] {
	if (text === "") return [];
	return (text.endsWith("\n") ? text.slice(0, -1) : text).split("\n");
}
