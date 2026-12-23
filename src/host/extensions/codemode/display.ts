// What the kernel's terminal shows: the bytes of its pty, and after a process's last ones why it ended. The newest of
// it is kept, so a page that opens the pane later, or loads again, draws what was there. A script is shown as it
// starts: the text for that is composed here, and the kernel process prints it, so it stands in order with what the
// scripts before it wrote.

/** How much of the newest output is kept, in characters. */
const KEPT = 512 * 1024;
/** Output gathers this long before the page is told: a script printing in a loop is a few events, not one per line. */
const GATHER_MS = 10;

const dim = (text: string) => `\x1b[2m${text}\x1b[22m`;

// A script's source in a terminal's own colours, which the page's theme decides: comments dim, strings green, numbers
// yellow, keywords magenta. One pass with one pattern; it tells no regular expression from a division.
const TOKEN =
	/(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`)|\b(\d[\w.]*)|\b(as|async|await|break|case|catch|class|const|continue|default|delete|do|else|export|extends|false|finally|for|from|function|if|import|in|instanceof|let|new|null|of|return|switch|throw|true|try|typeof|undefined|var|void|while|yield)\b/g;

function highlight(code: string): string {
	return code.replace(TOKEN, (token, comment, string, number) => {
		if (comment !== undefined) return dim(token);
		const color = string !== undefined ? 32 : number !== undefined ? 33 : 35;
		return `\x1b[${color}m${token}\x1b[39m`;
	});
}

/** The terminal's stream as the host keeps it. */
export class Display {
	readonly #emit: (data: string, at: number) => void;
	#kept = "";
	/** How many characters were ever emitted. */
	#end = 0;
	/** What was written since the last emit. */
	#gathered = "";
	#timer: NodeJS.Timeout | undefined;

	/** `emit` is called with what was written, and how much was written before it. */
	constructor(emit: (data: string, at: number) => void) {
		this.#emit = emit;
	}

	/** Bytes of the pty, or the host's own words. */
	write(data: string) {
		this.#gathered += data;
		this.#timer ??= setTimeout(() => this.#flush(), GATHER_MS);
	}

	#flush() {
		clearTimeout(this.#timer);
		this.#timer = undefined;
		const data = this.#gathered;
		if (data === "") return;
		this.#gathered = "";
		this.#emit(data, this.#end);
		this.#end += data.length;
		this.#kept += data;
		// Cut at a line's start, so what is kept never begins inside a control sequence.
		if (this.#kept.length > KEPT)
			this.#kept = this.#kept.slice(this.#kept.indexOf("\n", this.#kept.length - KEPT) + 1);
	}

	/** What announces a script: a dim line naming its cell, then its source, set off from what came before. */
	echo(cell: number, code: string): string {
		const first = this.#end === 0 && this.#gathered === "";
		return `${first ? "" : "\n"}${dim(`cell${cell}`)}\n${highlight(code.replace(/^\n+|\n+$/g, ""))}\n`;
	}

	/** The process ended: the screen and colours it may have left set are put back, then the reason. */
	ended(reason: string) {
		this.write(`\x1b[?1047l\x1b[!p\r\n${dim(reason)}\r\n`);
	}

	/** What is kept, and where it ends in the whole stream. */
	replay(): { data: string; end: number } {
		this.#flush();
		return { data: this.#kept, end: this.#end };
	}

	/** Forget what was shown: another session's kernel follows. */
	clear() {
		this.#flush();
		this.#kept = "";
	}
}
