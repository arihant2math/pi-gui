// A path as a command's argument, read as pi reads `/export` and `/import`: the first word, or what stands between
// quotes; a leading `~` is the home folder. In a page's own field the whole field is the path.

import { fullPath } from "../stores/info.ts";

/** The path `args` names, whole; none where nothing (or an open quote) is typed. */
export function pathArgument(args: string, home: string | undefined): string | undefined {
	const typed = args.trimStart();
	if (typed === "") return undefined;
	const quote = typed[0];
	if (quote === '"' || quote === "'") {
		const end = typed.indexOf(quote, 1);
		return end === -1 ? undefined : fullPath(typed.slice(1, end), home);
	}
	return fullPath(typed.split(/\s/, 1)[0] ?? "", home);
}

/** The path typed into a page's field, whole: spaces are part of it. One in quotes is read as an argument is. */
export function pathField(query: string, home: string | undefined): string | undefined {
	const typed = query.trim();
	return /^["']/.test(typed) ? pathArgument(typed, home) : typed === "" ? undefined : fullPath(typed, home);
}
