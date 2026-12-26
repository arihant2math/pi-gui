// A `diff` canvas: a unified patch file by file, each file's changes drawn as the Changes pane draws a file's (its
// lines numbered on both sides, colored in the file's language, the changed words marked). A text that is no patch
// shows as it is.

import { useMemo } from "react";
import { DiffLines } from "../changes/diff-lines.tsx";
import { codeLanguage } from "../kit/code/code-language.ts";
import styles from "./canvas-pane.module.css";
import { patchFiles } from "./patch.ts";

/** The files of `patch`, each under its path. */
export function DiffView({ patch }: { patch: string }) {
	const files = useMemo(() => patchFiles(patch), [patch]);
	if (files === undefined) return <pre className={styles.plain}>{patch}</pre>;
	return (
		<div className={styles.diff} data-canvas-diff="">
			{files.map(({ path, parsed }, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a patch may name a file twice, and its files never reorder.
				<section key={index}>
					{path === "" ? null : <h3 className={styles.path}>{path}</h3>}
					<DiffLines language={path === "" ? undefined : codeLanguage(path)} layout="unified" parsed={parsed} />
				</section>
			))}
		</div>
	);
}
