import assert from "node:assert/strict";
import { test } from "node:test";
import { patchFiles } from "./patch.ts";

const PATCH = `diff --git a/src/sum.ts b/src/sum.ts
index 1a2b3c4..5d6e7f8 100644
--- a/src/sum.ts
+++ b/src/sum.ts
@@ -8,3 +8,5 @@ export function sum(values: number[]) {
 	let total = 0;
-	for (const value of values) total += value;
+	for (const value of values) {
+		total += value;
+	}
 	return total;
@@ -40,2 +42,2 @@
-// old
+// new
 }
diff -u /dev/null notes.md
--- /dev/null
+++ b/notes.md
@@ -0,0 +1 @@
+-- a note
`;

/** A file's lines as a diff writes them, each after its numbers on the old and the new side. */
function written(patch: string) {
	return patchFiles(patch)?.map(({ path, parsed }) => ({
		path,
		lines: parsed.rows.map((row) =>
			row.kind === "hunk"
				? `@@ ${row.section}`
				: `${row.old ?? ""}|${row.new ?? ""}|${{ same: " ", add: "+", remove: "-" }[row.change]}${row.text}`,
		),
	}));
}

test("a patch reads into its files, with or without git's own header", () => {
	assert.deepEqual(written(PATCH), [
		{
			path: "src/sum.ts",
			lines: [
				"@@ export function sum(values: number[]) {",
				"8|8| \tlet total = 0;",
				"9||-\tfor (const value of values) total += value;",
				"|9|+\tfor (const value of values) {",
				"|10|+\t\ttotal += value;",
				"|11|+\t}",
				"10|12| \treturn total;",
				"@@ ",
				"40||-// old",
				"|42|+// new",
				"41|43| }",
			],
		},
		{ path: "notes.md", lines: ["@@ ", "|1|+-- a note"] },
	]);
});

test("a text that is no patch has no files", () => {
	assert.equal(patchFiles("not a patch\n--- still not"), undefined);
});
