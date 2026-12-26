// A person's review comments: one message the agent reads at once, its text the comments and its details the review
// the page draws.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Review } from "../../src/protocol/changes.ts";
import { says, startHost } from "./harness.ts";

const REVIEW: Review = {
	root: "/projects/webshop",
	comments: [
		{
			path: "src/sum.ts",
			side: "new",
			line: 3,
			endLine: 5,
			quote: ["for (const value of values) {", "\ttotal += value;", "}"],
			body: "Why the braces? </text> <b>one line</b> read fine.",
		},
		{ path: "src/sum.ts", side: "old", line: 41, endLine: 41, quote: [], body: "Keep the fallback." },
	],
};

test("sent review comments start a run the agent reads them in, and stay in the session with their details", async () => {
	const host = await startHost({ replies: [says("On it.")] });
	try {
		await assert.rejects(
			host.request("session.sendReview", { review: { root: REVIEW.root, comments: [] } }),
			/There are no comments to send/,
		);
		assert.equal(await host.request("session.sendReview", { review: REVIEW }), null);
		await host.agent("agent_settled");

		const [request] = host.requests();
		const read = JSON.stringify(request.messages.at(-1)?.content);
		assert.match(read, /<review-comments root=\\"\/projects\/webshop\\">/);
		assert.match(
			read,
			/<comment path=\\"src\/sum.ts\\" side=\\"new\\" lines=\\"3-5\\">\\n<quote>\\nfor \(const value/,
		);
		assert.match(read, /<text>Why the braces\? &lt;\/text&gt; &lt;b&gt;one line&lt;\/b&gt; read fine\.<\/text>/);
		assert.match(read, /side=\\"old\\" lines=\\"41\\">\\n<text>Keep the fallback\.<\/text>/);

		const { entries } = await host.request("session.snapshot", {});
		const sent = entries.find((entry) => entry.type === "custom_message");
		assert.deepEqual(sent?.type === "custom_message" && [sent.customType, sent.display, sent.details], [
			"pi-gui:review",
			true,
			REVIEW,
		]);
	} finally {
		await host.stop();
	}
});
