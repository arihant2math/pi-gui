// A person's review comments as the agent reads them: one message of the type `REVIEW_TYPE`, whose text is a
// `review-comments` element with a comment each (its file, side and lines, the lines' text and what the person
// says), and whose details are the review itself, which the page draws. After Pi Roam's plugins/vcs/send.ts.

import type { Review } from "../protocol/changes.ts";

/** The custom messages that carry a review. */
export const REVIEW_TYPE = "pi-gui:review";

/** What the model reads of `review`, every word of the person's and of the files escaped. */
export function reviewText({ root, comments }: Review): string {
	const lines = comments.map(({ path, side, line, endLine, quote, body }) => {
		const span = endLine > line ? `${line}-${endLine}` : `${line}`;
		const quoted = quote.length === 0 ? "" : `\n<quote>\n${escaped(quote.join("\n"))}\n</quote>`;
		return `<comment path="${escaped(path)}" side="${side}" lines="${span}">${quoted}\n<text>${escaped(body)}</text>\n</comment>`;
	});
	return `Review comments on the changes:\n<review-comments root="${escaped(root)}">\n${lines.join("\n")}\n</review-comments>`;
}

/**
 * `text` safe inside a double-quoted attribute or an element of text the model reads: markup and quotes escaped, so
 * what a person or a file says can't close the element it stands in or open another.
 */
function escaped(text: string): string {
	return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
