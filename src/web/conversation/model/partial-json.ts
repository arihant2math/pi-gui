// Reads the JSON text of a tool call's arguments while it is still being written.

/**
 * The object `text` describes so far: the text closed where it breaks off (an open string, array or object) and
 * parsed; `{}` while nothing of it parses.
 */
export function parsePartialJson(text: string): Record<string, unknown> {
	const whole = tryParse(text);
	if (whole !== undefined) return whole;
	const closers: string[] = [];
	let inString = false;
	let escaped = false;
	// Where the text can be cut so that what stands before it is whole: after a value, never inside a key or a number.
	let cut = 0;
	let cutClosers = 0;
	for (let i = 0; i < text.length; i++) {
		const char = text[i]!;
		if (inString) {
			if (escaped) escaped = false;
			else if (char === "\\") escaped = true;
			else if (char === '"') inString = false;
			continue;
		}
		if (char === '"') inString = true;
		else if (char === "{") closers.push("}");
		else if (char === "[") closers.push("]");
		else if (char === "}" || char === "]") closers.pop();
		else if (char !== ",") continue;
		if (char !== '"') {
			cut = char === "," ? i : i + 1;
			cutClosers = closers.length;
		}
	}
	const tail = closers.toReversed().join("");
	// An open string is a value being written: keep what it has. A dangling escape would swallow the closing quote.
	if (inString) {
		const closed = tryParse(`${escaped ? text.slice(0, -1) : text}"${tail}`);
		if (closed !== undefined) return closed;
	}
	return tryParse(text.slice(0, cut) + closers.slice(0, cutClosers).toReversed().join("")) ?? {};
}

function tryParse(text: string): Record<string, unknown> | undefined {
	try {
		const value: unknown = JSON.parse(text);
		return typeof value === "object" && value !== null && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: undefined;
	} catch {
		return undefined;
	}
}
