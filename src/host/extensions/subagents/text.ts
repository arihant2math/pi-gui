// Small text helpers of the subagent tools.

/** A duration the way the tools' results state it: `42s`, `3m07s`, `1h02m`. */
export function formatDuration(ms: number): string {
	const s = Math.max(0, Math.round(ms / 1000));
	if (s < 60) return `${s}s`;
	const m = Math.floor(s / 60);
	if (m < 60) return `${m}m${String(s % 60).padStart(2, "0")}s`;
	return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}m`;
}

/** `text` on one line, cut to `max` characters. */
export function oneLine(text: string, max = 60): string {
	const line = text.replace(/\s+/g, " ").trim();
	return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/** The first `max` characters of `text`, saying so when more were left out. */
export function head(text: string, max: number): string {
	return text.length <= max ? text : `${text.slice(0, max)}\n…[truncated]`;
}

/** One-line summary of a tool call, for a subagent's progress. */
export function describeToolCall(toolName: string, args: unknown): string {
	const a = (typeof args === "object" && args !== null ? args : {}) as Record<string, unknown>;
	const main =
		a.command ??
		a.path ??
		a.pattern ??
		a.query ??
		a.url ??
		a.prompt ??
		a.description ??
		(Object.keys(a).length ? JSON.stringify(a) : "");
	return `${toolName} ${String(main).replace(/\s+/g, " ").slice(0, 120)}`.trim();
}
