// An answer's Markdown, on Elanor's: GitHub's HTML drawn, pictures as links (the text may come from anyone), headings
// a step down so an answer never outranks the page. From Pi Roam's plugins/transcript/answer-markdown.tsx, without
// its mention and path chips.

import { githubTags } from "@earendil-works/elanor-markdown/core";
import {
	CodeBlock,
	Diagram,
	imageLinks,
	Markdown,
	type MarkdownCodeBlockProps,
	type MarkdownComponents,
	type MarkdownDiagramProps,
	type MarkdownHeadingProps,
	useMarkdownBlockOpen,
} from "@earendil-works/elanor-markdown/react";
import { Heading } from "@earendil-works/elanor-react";
import { createContext, memo, use } from "react";
import { usePiSetting } from "../../settings/pi/pi-setting.ts";
import styles from "./answer-markdown.module.css";

/** An answer's heading's level on the page, a step below the page's own. */
const LEVEL = { 1: 2, 2: 3, 3: 4, 4: 5, 5: 6, 6: 6 } as const;

/** Its size: an answer's largest heading is no larger than a section's. */
const SIZE = { 1: 4, 2: 5, 3: 6, 4: 6, 5: 6, 6: 6 } as const;

function AnswerHeading({ depth, children }: MarkdownHeadingProps) {
	return (
		<Heading level={LEVEL[depth]} size={SIZE[depth]} dir="auto">
			{children}
		</Heading>
	);
}

// Highlight only after the block settles or the answer is over: coloring the growing block's whole lines would repeat
// the work on every delta.
function AnswerCodeBlock(props: MarkdownCodeBlockProps) {
	return <CodeBlock {...props} language={useMarkdownBlockOpen() ? null : props.language} />;
}

/** Whether the answer a block is in is still being written. */
const WritingContext = createContext(false);

// A Mermaid block as pi's `markdown.mermaid` setting says: drawn as soon as it is whole, only once its answer is
// over, or left as its source.
function AnswerDiagram(props: MarkdownDiagramProps) {
	const mode = usePiSetting("markdown.mermaid");
	const writing = use(WritingContext);
	if (mode === "off" || (mode === "final" && writing))
		return <CodeBlock code={props.source} language={null} open={false} />;
	return <Diagram {...props} />;
}

/** What the answer draws differently from Elanor's defaults; a constant, so no block draws again for it. */
const COMPONENTS: Partial<MarkdownComponents> = {
	...imageLinks,
	heading: AnswerHeading,
	codeBlock: AnswerCodeBlock,
	diagram: AnswerDiagram,
};

/** `text` as Markdown; `writing` while more of it is on its way. */
export const AnswerMarkdown = memo(function AnswerMarkdown(props: {
	readonly text: string;
	readonly writing?: boolean;
}) {
	return (
		<div className={styles.markdown} data-transcript-markdown="">
			<WritingContext value={props.writing === true}>
				<Markdown allowedTags={githubTags} components={COMPONENTS} text={props.text} writing={props.writing} />
			</WritingContext>
		</div>
	);
});
