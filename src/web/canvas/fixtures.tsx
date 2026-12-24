// The canvases' fixtures: each kind in a pane's place, a picture on its way and one that couldn't be had, a canvas
// the agent removed, and one whose file is gone.

import type { Canvas } from "../../protocol/session.ts";
import { type Answers, fails } from "../fixtures/fake-server.ts";
import { defineFixture } from "../fixtures/fixtures.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { CanvasView } from "./canvas-pane.tsx";
import styles from "./fixtures.module.css";

function canvas(kind: Canvas["kind"], title: string, content: string, more: Partial<Canvas> = {}): Canvas {
	return {
		id: title.toLowerCase(),
		title,
		kind,
		content,
		path: undefined,
		language: undefined,
		line: undefined,
		error: undefined,
		updatedAt: 1,
		...more,
	};
}

const PAGE = `<h2>Deploy checklist</h2>
<p>Tick what is done. The agent hears of every tick.</p>
<form id="list">
	<p><label><input type="checkbox" name="migrations"> Migrations ran</label></p>
	<p><label><input type="checkbox" name="smoke"> Smoke test passed</label></p>
	<p><label><input type="checkbox" name="notes"> Release notes written</label></p>
	<button>Send</button>
</form>
<p id="sent" style="color: var(--pi-text-secondary)"></p>
<script>
	list.addEventListener("submit", (event) => {
		event.preventDefault();
		const done = [...new FormData(list).keys()];
		pi.send({ done });
		sent.textContent = "Sent: " + (done.join(", ") || "nothing yet");
	});
</script>`;

const DOCUMENT = `# Migration plan

The audit log moves to its own table in three steps. Nothing is dropped until the backfill is checked.

## Steps

1. Add \`audit_log\` with the new \`actor_id\` column.
2. Backfill from \`events\` in batches of 5,000 rows.
3. Switch the readers, then the writers.

| Step | Risk | Undo |
| --- | --- | --- |
| Add the table | none | drop it |
| Backfill | load on the primary | stop the job |
| Switch | readers see a gap | flip the flag back |

\`\`\`sql
INSERT INTO audit_log (id, actor_id, at)
SELECT id, actor, created_at FROM events WHERE kind = 'audit';
\`\`\`
`;

const CODE = `export function sum(values: readonly number[]): number {
	let total = 0;
	for (const value of values) {
		total += value;
	}
	return total;
}

/** The mean of \`values\`; NaN for none, as a division by zero would have it, which every caller has to check for before it shows the number to anyone. */
export function mean(values: readonly number[]): number {
	return sum(values) / values.length;
}
`;

const PATCH = `diff --git a/src/sum.ts b/src/sum.ts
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
diff --git a/test/sum.test.ts b/test/sum.test.ts
new file mode 100644
--- /dev/null
+++ b/test/sum.test.ts
@@ -0,0 +1,3 @@
+test("sums", () => {
+	assert.equal(sum([1, 2, 3]), 6);
+});
`;

/** A chart as a picture: 480 by 300, drawn in SVG. */
const CHART = btoa(
	`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300" viewBox="0 0 480 300"><rect width="480" height="300" fill="#f4f4f4"/><g fill="#3b6fd4"><rect x="60" y="180" width="60" height="80"/><rect x="150" y="120" width="60" height="140"/><rect x="240" y="150" width="60" height="110"/><rect x="330" y="60" width="60" height="200"/></g><path d="M40 260H440" stroke="#777"/></svg>`,
);

/** An icon as most are written: a `viewBox`, and no width or height. */
const ICON = btoa(
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#3b6fd4"/></svg>`,
);

/** `shown` in a pane's place, over a server answering `answers`. */
function Pane({ shown, answers }: { shown: Canvas | undefined; answers?: Answers }) {
	return (
		<FixtureWorld answers={answers}>
			<div className={styles.body}>
				<CanvasView canvas={shown} session="fixture" />
			</div>
		</FixtureWorld>
	);
}

const picture = canvas("image", "Requests per day", "", { path: "/Users/ann/code/webshop/requests.svg" });

defineFixture({ id: "canvas/html", render: () => <Pane shown={canvas("html", "Checklist", PAGE)} /> });
defineFixture({
	id: "canvas/html left",
	render: () => (
		<Pane shown={canvas("html", "Leaver", `<p>Leaving…</p><script>location.href = "/favicon.svg";</script>`)} />
	),
});
defineFixture({ id: "canvas/markdown", render: () => <Pane shown={canvas("markdown", "Plan", DOCUMENT)} /> });
defineFixture({
	id: "canvas/code",
	render: () => (
		<Pane shown={canvas("code", "sum.ts", CODE, { path: "/Users/ann/code/webshop/src/sum.ts", line: 9 })} />
	),
});
defineFixture({ id: "canvas/diff", render: () => <Pane shown={canvas("diff", "Changes", PATCH)} /> });
defineFixture({
	id: "canvas/image",
	render: () => (
		<Pane answers={{ "session.canvasImage": () => ({ mimeType: "image/svg+xml", data: CHART }) }} shown={picture} />
	),
});
defineFixture({
	id: "canvas/image without a size",
	render: () => (
		<Pane answers={{ "session.canvasImage": () => ({ mimeType: "image/svg+xml", data: ICON }) }} shown={picture} />
	),
});
defineFixture({ id: "canvas/image loading", render: () => <Pane shown={picture} /> });
defineFixture({
	id: "canvas/image failed",
	render: () => <Pane answers={{ "session.canvasImage": fails(`No such file: ${picture.path}`) }} shown={picture} />,
});
defineFixture({ id: "canvas/removed", render: () => <Pane shown={undefined} /> });
defineFixture({
	id: "canvas/file gone",
	render: () => (
		<Pane
			shown={canvas("code", "sum.ts", "", {
				path: "/Users/ann/code/webshop/src/sum.ts",
				error: "No such file: /Users/ann/code/webshop/src/sum.ts",
			})}
		/>
	),
});
