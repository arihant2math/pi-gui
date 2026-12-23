// The cycle of models as pi's `/scoped-models` edits it: switches, order, and "every model" as no list.

import assert from "node:assert/strict";
import { test } from "node:test";
import { moved, patternsOf, type Scope, scopeOf, sessionScope, toggled, withAll, without } from "./scope.ts";

const ALL = ["a/one", "a/two", "b/three"];
const keys = (scope: Scope) => scope?.map((entry) => entry.key);

test("every model is no list; switching one off lists the others, and switching it back on is no list again", () => {
	const off = toggled(undefined, ALL, "a/two");
	assert.deepEqual(keys(off), ["a/one", "b/three"]);
	assert.deepEqual(patternsOf(off), ["a/one", "b/three"]);
	const on = toggled(off, ALL, "a/two");
	assert.equal(on, undefined);
	assert.equal(patternsOf(on), null);
});

test("a model switched on joins the end of the cycle, and one moves a place at a time within it", () => {
	const scope = toggled(toggled([], ALL, "b/three"), ALL, "a/one");
	assert.deepEqual(keys(scope), ["b/three", "a/one"]);
	assert.deepEqual(keys(moved(scope, "a/one", -1)), ["a/one", "b/three"]);
	assert.equal(moved(scope, "a/one", 1), scope);
	assert.equal(moved(undefined, "a/one", 1), undefined);
});

test("all on and all off take the models given, a provider's or a search's, and leave the others", () => {
	const some = without(undefined, ALL, ["a/one", "a/two"]);
	assert.deepEqual(keys(some), ["b/three"]);
	assert.deepEqual(keys(withAll(some, ALL, ["a/one"])), ["b/three", "a/one"]);
	assert.equal(withAll(some, ALL, ["a/one", "a/two"]), undefined);
	assert.equal(withAll(some, ALL), undefined);
	// All off is an empty list, which pi cycles as every model until one is switched on.
	assert.deepEqual(without(some, ALL), []);
	assert.deepEqual(sessionScope([], ALL), []);
	assert.deepEqual(sessionScope(undefined, ALL), []);
});

test("an entry that names no usable model and a pinned thinking level are kept as written", () => {
	const scope = scopeOf({
		enabled: [{ provider: "a", id: "one", thinkingLevel: "high" }],
		unmatched: ["gone/*"],
	});
	assert.deepEqual(patternsOf(scope), ["a/one:high", "gone/*"]);
	const more = withAll(scope, ALL);
	// Every usable model is in, and the list stays a list: the pattern is still in it.
	assert.deepEqual(patternsOf(more), ["a/one:high", "gone/*", "a/two", "b/three"]);
	assert.deepEqual(sessionScope(scope, ALL), [{ key: "a/one", thinkingLevel: "high" }]);
	// Without the pattern the list names every model, and still says more than no list: the level it pins.
	assert.deepEqual(patternsOf(toggled(more, ALL, "gone/*")), ["a/one:high", "a/two", "b/three"]);
	const unpinned = withAll(
		scopeOf({ enabled: [{ provider: "a", id: "one", thinkingLevel: undefined }], unmatched: ["x"] }),
		ALL,
	);
	assert.equal(toggled(unpinned, ALL, "x"), undefined);
});
