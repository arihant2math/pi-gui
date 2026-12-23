// A path as a call's words show it.

/** The home folders a conversation's folder may be in. */
const HOME = /^(?:\/Users\/[^/]+|\/home\/[^/]+|\/root)(?=\/|$)/;

/**
 * `path` as a person writes it: from `cwd` when inside it, from `~` when inside the home folder `cwd` is in, else as
 * given (a relative path is relative to `cwd` already).
 */
export function shownPath(path: string, cwd: string): string {
	const folder = cwd.replace(/\/+$/, "");
	if (path === folder) return ".";
	if (folder !== "" && path.startsWith(`${folder}/`)) return path.slice(folder.length + 1);
	const home = HOME.exec(folder)?.[0];
	if (home !== undefined && (path === home || path.startsWith(`${home}/`))) return `~${path.slice(home.length)}`;
	return path.startsWith("./") ? path.slice(2) : path;
}
