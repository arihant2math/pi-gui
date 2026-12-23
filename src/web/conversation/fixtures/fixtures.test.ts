// Every fixture is a state the model can build: its events apply in order, and its rows have keys of their own.

import assert from "node:assert/strict";
import { test } from "node:test";
import { applyEvent } from "../model/events.ts";
import { KeptValues } from "../model/kept.ts";
import { conversationRows } from "../model/rows.ts";
import { createConversation } from "../model/state.ts";
import { conversationFixtures } from "./index.ts";

for (const fixture of conversationFixtures) {
	test(`${fixture.id}: its events apply in order and its rows have unique keys`, () => {
		let state = createConversation(fixture.snapshot);
		for (const event of fixture.events ?? []) {
			assert.ok(event.seq > state.seq, `event ${event.seq} comes after ${state.seq}`);
			state = applyEvent(state, event);
			assert.equal(state.seq, event.seq);
		}
		const keys = conversationRows(state, 2, new KeptValues()).map((row) => row.key);
		assert.equal(new Set(keys).size, keys.length);
	});
}
