// pi's opt-in notices, all switched on: a cache miss after an idle stretch and one after a model change, two cache
// warmings in a row, a compaction's cost, reasoning a provider left out, and the extra-usage warning.

import { assistant, chain, clock, entries, MODEL, OTHER_MODEL, snapshot, system, text, usage, user } from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock();

const before = entries(
	system(t(0)),
	user(t(0), "Which of the checkout tests are slow?"),
	assistant(t(1), [text("Three of them: the two that seed 500 orders each, and the PDF invoice test.")], {
		usage: usage(6, 24, 58_240, 310),
	}),
	user(t(12 * 60), "Can the seeding be shared between the two?"),
	assistant(t(1), [text("Yes. Both only read the orders, so one `beforeAll` in the suite can seed for both.")], {
		usage: usage(40, 31, 0, 61_400),
	}),
	{
		at: t(240),
		type: "usage",
		kind: "cache_warm",
		provider: MODEL.provider,
		model: MODEL.id,
		usage: usage(4, 1, 61_471),
	},
	{
		at: t(240),
		type: "usage",
		kind: "cache_warm",
		provider: MODEL.provider,
		model: MODEL.id,
		usage: usage(4, 1, 61_471),
	},
	user(t(30), "Do that."),
	assistant(t(1), [text("Done: `checkout.suite.ts` seeds once, and both tests dropped their own seeding.")], {
		usage: usage(12, 28, 61_471, 180),
		diagnostics: [
			{
				type: "anthropic_input_transformations",
				timestamp: 0,
				details: {
					transformations: [
						{ type: "thinking_dropped", reason: "signature_invalid" },
						{ type: "thinking_dropped", reason: "signature_invalid" },
					],
				},
			},
		],
	}),
);

const after = chain(
	before,
	{
		at: t(60),
		type: "compaction",
		summary: "## Goal\nMake the checkout tests faster.\n\n## Progress\n- [x] The two order tests share one seeding.",
		firstKeptEntryId: before.at(-1)!.id,
		tokensBefore: 61_691,
		usage: usage(4, 602, 0, 21_034),
		fromHook: false,
	},
	{ at: t(5), type: "model_change", provider: OTHER_MODEL.provider, modelId: OTHER_MODEL.id },
	user(t(20), "And the invoice test?"),
	assistant(t(1), [text("It renders a real PDF. A stub renderer would do: the test only checks the totals.")], {
		provider: OTHER_MODEL.provider,
		model: OTHER_MODEL.id,
		usage: usage(2_140, 26, 0, 0),
	}),
	user(t(20), "Stub it."),
	assistant(t(1), [text("The invoice test now uses `stubRenderer`. The suite runs in 9s, down from 41s.")], {
		provider: OTHER_MODEL.provider,
		model: OTHER_MODEL.id,
		usage: usage(30, 24, 24_166, 0),
	}),
	{ at: t(5), type: "model_change", provider: MODEL.provider, modelId: MODEL.id },
	user(t(20), "Thanks. Anything else slow?"),
	assistant(t(1), [text("No. Everything else in the suite takes under a second.")], {
		usage: usage(24_390, 14, 0, 0),
	}),
);

/** A conversation with every notice in it. */
export const notices: ConversationFixture = {
	id: "notices",
	title: "pi's notices and warnings",
	snapshot: snapshot("notices", [...before, ...after], { extraUsage: true }),
	settings: {
		notices: { cacheMisses: true, cacheWarming: true, compactionCosts: true, reasoningDrops: true },
	},
};
