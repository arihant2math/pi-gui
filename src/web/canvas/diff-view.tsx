// A `diff` canvas: a unified patch file by file, each file's changes drawn by the conversation's diff lines, colored
// in the file's language.

import { useMemo } from "react";
import { DiffLines } from "../conversation/tools/diff-lines.tsx";
import { codeLanguage } from "../kit/code/code-language.ts";
import styles from "./canvas-pane.module.css";
import { patchFiles } from "./patch.ts";

/** The files of `patch`, each under its path. */
export function DiffView({ patch }: { patch: string }) {
	const files = useMemo(() => patchFiles(patch), [patch]);
	return (
		<div className={styles.diff} data-canvas-diff="">
			{files.map(({ path, lines }, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a patch may name a file twice, and its files never reorder.
				<section key={index}>
					{path === "" ? null : <h3 className={styles.path}>{path}</h3>}
					<pre className={styles.changes}>
						<code>
							<DiffLines form="numbered" language={path === "" ? undefined : codeLanguage(path)} lines={lines} />
						</code>
					</pre>
				</section>
			))}
		</div>
	);
}
