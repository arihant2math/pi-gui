// What a terminal wrote, as much of it as is kept for a page that attaches later. What is cut off leaves behind what
// it switched on or off, and a full-screen program's output never pushes out the shell's screen it covers.

/** How many characters are kept of each screen. */
const kept = 256 * 1024;

/** The switches to the alternate screen and back, and a full reset. */
const screenSwitch = /\x1b(?:\[\?(?:\d+;)*1049(?:;\d+)*([hl])|c)/g;

/** The start of an escape sequence whose rest is still to come. */
const unfinished = /\x1b(?:\[[0-?]*[ -/]*)?$/;

/**
 * What a cut may not split: a control sequence (its parameters, its end), a string, a short escape, a wide character.
 * The plain text between them comes first, in short pieces, so that a search through it ends near the cut.
 */
const whole =
	/([^\x1b\ud800-\udbff]{1,1024})|\x1b(?:\[([0-?]*)([ -/]*[@-~])|[\]PX^_][^\x07\x1b]*(?:\x07|(?=\x1b))|[ -/]*[0-~])|[\ud800-\udbff][\udc00-\udfff]/g;

/** One screen's output, its oldest part cut off. */
class ScreenOutput {
	/** Something was cut off. */
	cut = false;
	private text = "";
	/** What the part cut off set and is still set: the last sequence for each thing, in the order they came. */
	private readonly settings = new Map<string, string>();
	/** The Kitty keyboard flags the part cut off left on their stack. */
	private keyboard = [0];

	add(data: string): void {
		this.text += data;
		if (this.text.length > kept) this.cutTo(this.text.length - kept);
	}

	/** The output, after what the part cut off had set. */
	read(): string {
		const [base, ...pushed] = this.keyboard;
		const keyboard = (base ? `\x1b[=${base}u` : "") + pushed.map((flags) => `\x1b[>${flags}u`).join("");
		return [...this.settings.values()].join("") + keyboard + this.text;
	}

	/** Cuts everything off; answers what it had set that holds for either screen. */
	leave(): string {
		this.cutTo(this.text.length);
		return [...this.settings.values()].join("");
	}

	/** Cuts off the first `length` characters, and the rest of a sequence that would be split. */
	private cutTo(length: number): void {
		let end = length;
		for (const match of this.text.matchAll(whole)) {
			if (match.index >= length) break;
			if (match[1] !== undefined) continue;
			this.note(match[0], match[2], match[3]);
			end = Math.max(end, match.index + match[0].length);
		}
		this.text = this.text.slice(end);
		this.cut = true;
	}

	/** Takes note of a sequence that is cut off, where what it sets lasts. */
	private note(sequence: string, parameters = "", final = ""): void {
		if ((final === "h" || final === "l") && parameters.startsWith("?")) {
			// Private modes: the mouse, the cursor, application cursor keys, bracketed paste.
			for (const mode of parameters.slice(1).split(";")) this.set(`?${mode}`, `\x1b[?${mode}${final}`);
		} else if (sequence === "\x1b=" || sequence === "\x1b>") this.set("keypad", sequence);
		else if (final === " q") this.set("cursor shape", sequence);
		else if (final === "m" && /^>4(;|$)/.test(parameters)) this.set("modifyOtherKeys", sequence);
		else if (final === "u") this.noteKeyboard(parameters);
	}

	private set(name: string, sequence: string): void {
		this.settings.delete(name);
		this.settings.set(name, sequence);
	}

	/** The Kitty keyboard protocol: `>` pushes flags, `<` pops so many, `=` changes the current ones. */
	private noteKeyboard(parameters: string): void {
		const [value = 0, how = 1] = parameters.slice(1).split(";").map(Number);
		const current = this.keyboard.at(-1) ?? 0;
		if (parameters.startsWith(">")) this.keyboard = [...this.keyboard, value].slice(-8);
		else if (parameters.startsWith("<")) this.keyboard = this.keyboard.slice(0, -(value || 1));
		else if (parameters.startsWith("="))
			this.keyboard.splice(-1, 1, how === 2 ? current | value : how === 3 ? current & ~value : value);
		if (this.keyboard.length === 0) this.keyboard = [0];
	}
}

/** A terminal's output as a page that attaches is to be sent it. */
export class KeptOutput {
	private normal = new ScreenOutput();
	/** The full-screen program's, while one is on the alternate screen. */
	private alternate: ScreenOutput | undefined;
	/** An escape sequence that came in part. */
	private rest = "";

	add(data: string): void {
		const text = this.rest + data;
		this.rest = unfinished.exec(text)?.[0] ?? "";
		const end = text.length - this.rest.length;
		let from = 0;
		for (const match of text.matchAll(screenSwitch)) {
			const to = match.index + match[0].length;
			if (match[1] === "h" && !this.alternate) {
				this.normal.add(text.slice(from, to));
				this.alternate = new ScreenOutput();
			} else if (match[1] === "l" && this.alternate) {
				// Nothing shows what the program drew any more.
				this.alternate.add(text.slice(from, match.index));
				this.normal.add(this.alternate.leave() + match[0]);
				this.alternate = undefined;
			} else if (match[1] === undefined) {
				this.normal = new ScreenOutput();
				this.normal.add(match[0]);
				this.alternate = undefined;
			} else continue;
			from = to;
		}
		(this.alternate ?? this.normal).add(text.slice(from, end));
	}

	read(): string {
		return this.normal.read() + (this.alternate?.read() ?? "") + this.rest;
	}

	/** Part of what a full-screen program drew is cut off, and it may still be on its screen. */
	get screenCut(): boolean {
		return this.alternate?.cut ?? false;
	}
}
