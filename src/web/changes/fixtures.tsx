// The changes' fixtures: the pane over a branch with uncommitted changes and commits, a folder in no repository, a
// repository that couldn't be read, and a person's sent comments as the transcript shows them.

import type { ChangedFiles, Review, Stack } from "../../protocol/changes.ts";
import { type Answers, fails } from "../fixtures/fake-server.ts";
import { defineFixture } from "../fixtures/fixtures.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { Changes } from "./changes-pane.tsx";
import styles from "./fixtures.module.css";
import { ReviewCard } from "./review-card.tsx";

const ROOT = "/Users/ann/code/webshop";
const NOW = Date.now();
const HOUR = 3_600_000;

const STACK: Stack = {
	root: ROOT,
	branch: "audit-log",
	base: { name: "origin/main", revision: "9f3c1d2e" },
	revisions: [
		{ revision: "working", kind: "working", short: "", title: "", author: "", at: NOW },
		{
			revision: "4b825dc6",
			kind: "commit",
			short: "4b825dc",
			title: "Backfill in batches",
			author: "Ann",
			at: NOW - HOUR,
		},
		{
			revision: "1a2b3c4d",
			kind: "commit",
			short: "1a2b3c4",
			title: "Add the audit log table",
			author: "Ann",
			at: NOW - 26 * HOUR,
		},
	],
	cut: false,
};

const SUM = `diff --git a/src/sum.ts b/src/sum.ts
index 1a2b3c4..5d6e7f8 100644
--- a/src/sum.ts
+++ b/src/sum.ts
@@ -1,5 +1,7 @@
 export function sum(values: readonly number[]): number {
 	let total = 0;
-	for (const value of values) total += value;
+	for (const value of values) {
+		total += value;
+	}
 	return total;
 }
@@ -40,3 +42,3 @@ export function mean(values: readonly number[]): number {
-	return sum(values) / values.length || 0;
+	return sum(values) / values.length;
 }
`;

const TEST = `diff --git a/test/sum.test.ts b/test/sum.test.ts
new file mode 100644
--- /dev/null
+++ b/test/sum.test.ts
@@ -0,0 +1,3 @@
+test("sums", () => {
+	assert.equal(sum([1, 2, 3]), 6);
+});
`;

const RENAMED = `diff --git a/docs/plan.md b/docs/migration.md
similarity index 100%
rename from docs/plan.md
rename to docs/migration.md
`;

const FILES: ChangedFiles = {
	files: [
		{
			path: "docs/migration.md",
			previous: "docs/plan.md",
			status: "renamed",
			additions: 0,
			deletions: 0,
			binary: false,
		},
		{ path: "public/logo.png", status: "modified", additions: 0, deletions: 0, binary: true },
		{ path: "src/sum.ts", status: "modified", additions: 4, deletions: 2, binary: false },
		{ path: "test/sum.test.ts", status: "added", additions: 3, deletions: 0, binary: false },
	],
	folders: [{ path: "eval/runs", files: 4260 }],
	cut: false,
};

const PATCHES: Record<string, string> = { "src/sum.ts": SUM, "test/sum.test.ts": TEST, "docs/migration.md": RENAMED };

const repository: Answers = {
	"git.stack": () => ({ kind: "repository", stack: STACK }),
	"git.files": ({ folder }) => (folder === undefined ? FILES : { files: [], folders: [], cut: false }),
	"git.patch": ({ path }) => ({ text: PATCHES[path] ?? "", cut: false }),
	"session.sendReview": () => null,
};

/** The pane's body in the window, over a server answering `answers`. */
function Pane({ answers }: { answers: Answers }) {
	return (
		<FixtureWorld answers={answers}>
			<div className={styles.body}>
				<Changes cwd={ROOT} running={false} session="fixture changes" shown />
			</div>
		</FixtureWorld>
	);
}

const REVIEW: Review = {
	root: ROOT,
	comments: [
		{
			path: "src/sum.ts",
			side: "new",
			line: 3,
			endLine: 5,
			quote: ["\tfor (const value of values) {", "\t\ttotal += value;", "\t}"],
			body: "Why the braces? The one-liner read fine, and `reduce` would say it in one expression.",
		},
		{
			path: "src/sum.ts",
			side: "old",
			line: 41,
			endLine: 41,
			quote: ["\treturn sum(values) / values.length || 0;"],
			body: "This turned `NaN` into 0 for an empty list. Callers rely on that: keep it.",
		},
	],
};

defineFixture({ id: "changes/branch", render: () => <Pane answers={repository} /> });
defineFixture({ id: "changes/loading", render: () => <Pane answers={{}} /> });
defineFixture({
	id: "changes/no repository",
	render: () => <Pane answers={{ "git.stack": () => ({ kind: "none" }) }} />,
});
defineFixture({
	id: "changes/failed",
	render: () => (
		<Pane
			answers={{
				"git.stack": fails("Couldn't read the repository. Git failed: git isn't installed on this machine."),
			}}
		/>
	),
});
defineFixture({
	id: "changes/sent comments",
	render: () => (
		<FixtureWorld>
			<div className={styles.column}>
				<ReviewCard
					row={{
						kind: "custom",
						key: "c:review",
						customType: "pi-gui:review",
						text: "",
						images: [],
						details: REVIEW,
					}}
				/>
			</div>
		</FixtureWorld>
	),
});
