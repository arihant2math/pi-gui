import assert from "node:assert/strict";
import { test } from "node:test";
import { patchFiles } from "./patch.ts";

const PATCH = `diff --git a/src/sum.ts b/src/sum.ts
index 1a2b3c4..5d6e7f8 100644
--- a/src/sum.ts
+++ b/src/sum.ts
@@ -8,4 +8,5 @@ export function sum(values: number[]) {
 	let total = 0;
-	for (const value of values) total += value;
+	for (const value of values) {
+		total += value;
+	}
 	return total;
@@ -40,2 +41,2 @@
-// old
+// new
 }
diff --git a/notes.md b/notes.md
new file mode 100644
--- /dev/null
+++ b/notes.md
@@ -0,0 +1 @@
+-- a note
`;

test("a patch reads into its files' numbered lines", () => {
	assert.deepEqual(patchFiles(PATCH), [
		{
			path: "src/sum.ts",
			lines: [
				"  8 \tlet total = 0;",
				"- 9 \tfor (const value of values) total += value;",
				"+ 9 \tfor (const value of values) {",
				"+10 \t\ttotal += value;",
				"+11 \t}",
				" 12 \treturn total;",
				" ...",
				"-40 // old",
				"+41 // new",
				" 42 }",
			],
		},
		{ path: "notes.md", lines: ["+ 1 -- a note"] },
	]);
});

test("a text that is no patch stays as it is", () => {
	assert.deepEqual(patchFiles("not a patch\n--- still not"), [{ path: "", lines: ["not a patch", "--- still not"] }]);
});
