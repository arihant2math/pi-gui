import assert from "node:assert/strict";
import { test } from "node:test";
import { navigate } from "./acts.ts";
import type { TreeHold } from "./hold.ts";

/** A hold whose server and composer write down what they are asked, in order. */
function holdWith(running: boolean): { hold: TreeHold; asked: unknown[] } {
	const asked: unknown[] = [];
	const hold = {
		session: "one",
		state: () => ({ session: { activity: { running } } }),
		server: {
			call: async (method: string) => {
				asked.push(method);
				return method === "session.abort"
					? { steering: ["steer"], followUp: ["follow"] }
					: { cancelled: false, aborted: false, editorText: "first" };
			},
		},
		composer: {
			current: {
				insert: (text: string) => asked.push(["insert", text]),
				takeBack: (texts: readonly string[]) => asked.push(["takeBack", ...texts]),
			},
		},
	};
	return { hold: hold as unknown as TreeHold, asked };
}

test("a move during a run stops it and takes the queue back first, so the edited message ends up in front", async () => {
	const { hold, asked } = holdWith(true);
	assert.deepEqual(await navigate(hold, "a", { summarize: false }, "insert"), { kind: "moved", offered: true });
	assert.deepEqual(asked, ["session.abort", ["takeBack", "steer", "follow"], "session.navigate", ["insert", "first"]]);
});

test("a move while nothing runs stops nothing", async () => {
	const { hold, asked } = holdWith(false);
	await navigate(hold, "a", { summarize: false }, "insert");
	assert.deepEqual(asked, ["session.navigate", ["insert", "first"]]);
});
