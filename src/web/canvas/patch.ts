// A unified patch (`git diff`'s output) read into its files, each as the numbered lines the conversation's diff block
// draws: `+12 text`, `-12 text`, ` 12 text`, and ` ...` between two hunks. Pure.

/** One file of a patch. */
export interface PatchFile {
	/** The file's path as the patch names it; empty for hunks under no file. */
	readonly path: string;
	readonly lines: readonly string[];
}

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/** A header's path without git's `a/` or `b/`; none for `/dev/null`. */
function pathOf(header: string): string | undefined {
	const path = header.slice(4).split("\t")[0]?.trim() ?? "";
	return path === "/dev/null" ? undefined : path.replace(/^[ab]\//, "");
}

/** The files of `patch`. A text that is no patch is one file of its own lines. */
export function patchFiles(patch: string): readonly PatchFile[] {
	const files: { path: string; rows: { sign: string; number: number | undefined; text: string }[] }[] = [];
	let file: (typeof files)[number] | undefined;
	let old = 0;
	let next = 0;
	let inHunk = false;
	const start = (path: string) => {
		file = { path, rows: [] };
		files.push(file);
		inHunk = false;
	};
	for (const line of patch.replace(/\n$/, "").split("\n")) {
		const hunk = HUNK.exec(line);
		if (line.startsWith("diff --git ")) start(line.split(" b/").at(-1) ?? "");
		else if (!inHunk && line.startsWith("--- ")) {
			// Without git's own header, the two path lines begin a file.
			if (file === undefined || file.rows.length > 0) start(pathOf(line) ?? "");
		} else if (!inHunk && line.startsWith("+++ ")) {
			if (file !== undefined) file.path = pathOf(line) ?? file.path;
		} else if (hunk !== null) {
			if (file === undefined) start("");
			if (file !== undefined && file.rows.length > 0) file.rows.push({ sign: "", number: undefined, text: " ..." });
			old = Number(hunk[1]);
			next = Number(hunk[2]);
			inHunk = true;
		} else if (inHunk && file !== undefined && /^([ +-]|$)/.test(line)) {
			// A blank line is a context line whose one space was trimmed on the way.
			const sign = line[0] ?? " ";
			file.rows.push({ sign, number: sign === "-" ? old : next, text: line.slice(1) });
			if (sign !== "+") old++;
			if (sign !== "-") next++;
		} else if (inHunk && !line.startsWith("\\")) inHunk = false;
	}
	if (!files.some((each) => each.rows.length > 0)) return [{ path: "", lines: patch.replace(/\n$/, "").split("\n") }];
	return files.map(({ path, rows }) => {
		// An even width, so the code starts on a tab stop and its indentation keeps its steps.
		const width = Math.ceil(String(Math.max(0, ...rows.map((row) => row.number ?? 0))).length / 2) * 2;
		const lines = rows.map(({ sign, number, text }) =>
			number === undefined ? text : `${sign}${String(number).padStart(width)} ${text}`,
		);
		return { path, lines };
	});
}
