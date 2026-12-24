import assert from "node:assert/strict";
import { test } from "node:test";
import { pageEngines } from "./engines.ts";

const LINE = "export const total = (prices: number[]) => prices.reduce((a, b) => a + b, 0);";

test("a line is colored to its end however slow the machine", async (t) => {
	const contents = (tokens: readonly { readonly content: string }[] | undefined) =>
		tokens?.map((token) => token.content);
	const { markdown, code } = pageEngines();
	const grammar = await code.load("typescript");
	assert(grammar.kind === "ready");
	// A second passes between any two looks at the clock.
	const clock = [0];
	t.mock.method(Date, "now", () => clock.push(0) * 1000);
	const colored = grammar.tokenize(LINE, undefined);
	assert(colored.kind === "tokens");
	const inCode = contents(colored.lines[0]);
	assert(inCode?.includes("reduce"), `cut short: ${JSON.stringify(inCode)}`);
	const block = await markdown.highlighter?.highlight(LINE, "typescript");
	assert.deepEqual(contents(block?.[0]), inCode);
});
