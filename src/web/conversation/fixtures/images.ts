// Pictures: a message of the person's with two, and one the agent read from a file. Each is a small drawing behind a
// `data:` URL, which the views take as the picture's whole address.

import { assistant, callId, clock, entries, image, snapshot, system, text, toolCall, toolResult } from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

function drawing(width: number, height: number, shapes: string): string {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#f4f4f2"/>${shapes}</svg>`;
	return `data:image/svg+xml;base64,${btoa(svg)}`;
}

// A product page on a desktop: a header, a picture, lines of text and a button.
const DESKTOP = drawing(
	640,
	400,
	'<rect width="640" height="48" fill="#d9d9d4"/><rect x="32" y="80" width="260" height="260" fill="#c9c9c2"/><rect x="324" y="88" width="220" height="20" fill="#8a8a82"/><rect x="324" y="124" width="280" height="10" fill="#c9c9c2"/><rect x="324" y="144" width="250" height="10" fill="#c9c9c2"/><rect x="324" y="300" width="120" height="36" rx="4" fill="#4a4a45"/>',
);

// The same page on a phone, the button cut off at the right edge.
const PHONE = drawing(
	180,
	360,
	'<rect width="180" height="32" fill="#d9d9d4"/><rect x="12" y="44" width="156" height="156" fill="#c9c9c2"/><rect x="12" y="214" width="120" height="14" fill="#8a8a82"/><rect x="12" y="240" width="156" height="8" fill="#c9c9c2"/><rect x="92" y="300" width="120" height="32" rx="4" fill="#4a4a45"/>',
);

// A screenshot after the fix.
const FIXED = drawing(
	180,
	360,
	'<rect width="180" height="32" fill="#d9d9d4"/><rect x="12" y="44" width="156" height="156" fill="#c9c9c2"/><rect x="12" y="214" width="120" height="14" fill="#8a8a82"/><rect x="12" y="240" width="156" height="8" fill="#c9c9c2"/><rect x="12" y="300" width="156" height="32" rx="4" fill="#4a4a45"/>',
);

const t = clock();

const edit = toolCall(callId("images edit"), "edit", {
	path: "src/pages/product.css",
	edits: [{ oldText: "\twidth: 120px;\n\tmargin-left: 80px;\n", newText: "\twidth: 100%;\n" }],
});
const shot = toolCall(callId("images shot"), "bash", {
	command: "node scripts/shot.mjs /products/kettle --width 390 --out /tmp/product-390.png",
});
const look = toolCall(callId("images look"), "read", { path: "/tmp/product-390.png" });

/** Pictures in a message and in a tool's result. */
export const images: ConversationFixture = {
	id: "images",
	title: "Pictures",
	snapshot: snapshot(
		"images",
		entries(
			system(t(0)),
			{
				role: "user",
				content: [
					text("The Buy button is fine on desktop but runs off the screen on my phone. Screenshots of both."),
					image(DESKTOP),
					image(PHONE),
					// pi's note to the model about a picture it shrank: a transcript leaves it out.
					text(
						"[Image: original 2500x2500, displayed at 2000x2000. Multiply coordinates by 1.25 to map to original image.]",
					),
				],
				timestamp: t(0),
			},
			assistant(t(1), [
				text(
					"The button has a fixed width and a left margin that only fits wide screens. I'll make it fill the column.",
				),
				edit,
			]),
			toolResult(t(4), edit, "Successfully replaced 1 block(s) in src/pages/product.css.", {
				durationMs: 5,
				details: {
					diff: "    ...\n 41 .buy {\n-42 \twidth: 120px;\n-43 \tmargin-left: 80px;\n+42 \twidth: 100%;\n 44 \theight: 36px;\n    ...",
					patch: "--- src/pages/product.css\n+++ src/pages/product.css\n@@ -41,4 +41,3 @@\n .buy {\n-\twidth: 120px;\n-\tmargin-left: 80px;\n+\twidth: 100%;\n \theight: 36px;\n",
					firstChangedLine: 42,
				},
			}),
			assistant(t(1), [shot]),
			toolResult(t(5), shot, "wrote /tmp/product-390.png (390x780)\n", { durationMs: 3120 }),
			assistant(t(1), [look]),
			toolResult(t(2), look, [{ type: "text", text: "Read image file [image/svg+xml]" }, image(FIXED)], {
				durationMs: 61,
			}),
			assistant(t(1), [
				text(
					"At 390 pixels wide the button now spans the column and nothing is cut off. Desktop is unchanged, since the column there is already 120 pixels.",
				),
			]),
		),
	),
};
