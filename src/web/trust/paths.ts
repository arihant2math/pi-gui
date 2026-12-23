// A folder's parent and its own name as the page works them out, to name them in the trust choices.

/** The folder above `folder`; none above the root. */
export function parentOf(folder: string): string | undefined {
	const trimmed = folder.replace(/\/+$/, "");
	if (trimmed === "") return undefined;
	const parent = trimmed.slice(0, trimmed.lastIndexOf("/"));
	return parent === "" ? "/" : parent;
}

/** A folder's own name: the last part of its path; the root's is the root. */
export function nameOf(folder: string): string {
	return folder.replace(/\/+$/, "").split("/").at(-1) || "/";
}
