// A tool's text without what only a terminal understands. A command that is told to colour its output does so wherever
// it writes; pi leaves that in the result and strips it as it draws (its `core/tools/render-utils.js`), and so does the
// page. pi exports neither expression, so they are copied from its `utils/ansi.js` (after chalk's ansi-regex, MIT) and
// `utils/shell.js`.

// An OSC sequence (a link, a title) up to its end; else a CSI or a shorter sequence.
const ESCAPE =
	/\x1b\][\s\S]*?(?:\x07|\x1b\\|\x9c)|(?:(?:\x1b\[|\x9b)[<=>]|[\x1b\x9b][[\]()#;?]*)(?:\d{1,4}(?:[;:]\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]/g;
// Control characters but tab and newline, a carriage return among them, and Unicode's interlinear marks.
const CONTROL = /[\x00-\x08\x0b-\x1f\ufff9-\ufffb]/g;

/** `text`, a tool's, as it reads: without escape sequences and control characters. */
export function plainText(text: string): string {
	return text.replace(ESCAPE, "").replace(CONTROL, "");
}
