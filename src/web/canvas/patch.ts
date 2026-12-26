// A unified patch of several files (`git diff`'s output) cut into its files, each read as the Changes pane reads one
// file's patch (`changes/patch.ts`). Pure.

import { type ParsedPatch, parsePatch } from "../changes/patch.ts";

/** One file of a patch. */
export interface PatchFile {
	/** The file's path as the patch names it; empty for hunks under no file. */
	readonly path: string;
	readonly parsed: ParsedPatch;
}

/** A header's path without git's `a/` or `b/`; none for `/dev/null`. */
function pathOf(header: string): string | undefined {
	const path = header.slice(4).split("\t")[0]?.trim() ?? "";
	return path === "/dev/null" ? undefined : path.replace(/^[ab]\//, "");
}

/** The files of `patch`; none for a text that has no hunk, which is no patch. */
export function patchFiles(patch: string): readonly PatchFile[] | undefined {
	const lines = patch.replace(/\n$/, "").split("\n");
	const files: { path: string; from: number; hunks: boolean }[] = [];
	let file: (typeof files)[number] | undefined;
	let inHunk = false;
	const start = (path: string, from: number) => {
		file = { path, from, hunks: false };
		files.push(file);
		inHunk = false;
	};
	for (const [at, line] of lines.entries()) {
		if (line.startsWith("diff --git ")) start(line.split(" b/").at(-1) ?? "", at);
		else if (!inHunk && line.startsWith("--- ")) {
			// Without git's own header, the two path lines begin a file.
			if (file === undefined || file.hunks) start(pathOf(line) ?? "", at);
		} else if (!inHunk && line.startsWith("+++ ")) {
			if (file !== undefined) file.path = pathOf(line) ?? file.path;
		} else if (line.startsWith("@@ ")) {
			if (file === undefined) start("", at);
			if (file !== undefined) file.hunks = true;
			inHunk = true;
			// A blank line is a context line whose one space was trimmed on the way.
		} else if (inHunk && !/^([ +-]|$)/.test(line)) inHunk = false;
	}
	if (!files.some((each) => each.hunks)) return undefined;
	return files.map(({ path, from }, index) => ({
		path,
		parsed: parsePatch(lines.slice(from, files[index + 1]?.from).join("\n")),
	}));
}
