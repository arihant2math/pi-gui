// What a session records besides messages: the model and thinking level changed in the middle, a branch left and
// summarized, an extension's messages (one shown, one not), and a skill called.

import { assistant, chain, clock, entries, OTHER_MODEL, snapshot, system, text, usage, user } from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock();
const other = {
	api: "openai-codex-responses",
	provider: OTHER_MODEL.provider,
	model: OTHER_MODEL.id,
	thinkingLevel: "low",
} as const;

const main = entries(
	system(t(0)),
	user(t(0), "What does the `orders:reconcile` script do?"),
	assistant(t(1), [
		text(
			"It compares yesterday's orders with the payment provider's settlements and writes any that don't match to `reports/unmatched.csv`.",
		),
	]),
	{ at: t(30), type: "model_change", provider: OTHER_MODEL.provider, modelId: OTHER_MODEL.id },
	{ at: t(2), type: "thinking_level_change", thinkingLevel: "low" },
	user(t(6), "And when does it run?"),
	assistant(
		t(1),
		[text("Every night at 02:15 UTC, from the `reconcile` job in `.github/workflows/nightly.yml`.")],
		other,
	),
);

// A question asked and answered, then left: the conversation went back to before it.
const left = chain(
	main,
	user(t(40), "Could it run hourly instead?"),
	assistant(
		t(1),
		[
			text(
				"It could, but the provider publishes settlements once a day, so every run but one would find nothing new.",
			),
		],
		other,
	),
);

const skill = `<skill name="release" location="/Users/sam/code/webshop/.pi/skills/release/SKILL.md">
References are relative to /Users/sam/code/webshop/.pi/skills/release.

# Release

Cut a release of the shop.

1. Make sure \`main\` is green.
2. Bump the version with \`npm version\`.
3. Write the changelog entry from the merged pull requests.
4. Tag and push; the deploy job does the rest.
</skill>

a patch release, with the reconcile fix`;

const back = chain(
	[...main, ...left],
	{
		at: t(25),
		type: "branch_summary",
		fromId: left.at(-1)!.id,
		summary:
			"The user explored a different conversation branch before returning here.\nSummary of that exploration:\n\n## Goal\nFind out whether `orders:reconcile` could run hourly instead of nightly.\n\n## Progress\n### Done\n- [x] Established that the payment provider publishes settlements once a day, so hourly runs would find nothing new.\n\n## Key Decisions\n- **Keep the nightly schedule.**\n\n## Next Steps\n1. None; the schedule stays as it is.",
		details: { readFiles: [], modifiedFiles: [] },
		usage: usage(2, 118, 0, 2517),
		fromHook: false,
	},
	user(t(12), "Search the web for how other shops handle settlement mismatches."),
	assistant(t(1), [text("I've started the search; the pages are being fetched.")], other),
	{
		at: t(9),
		type: "custom_message",
		customType: "web-search-content-ready",
		content: "Content fetched for 4/4 URLs [mws9p3fn617fz9]. Full page content now available.",
		display: true,
	},
	{
		at: t(1),
		type: "custom_message",
		customType: "task-notification",
		content:
			"<task-notification>\n<task-id>a6vdum3</task-id>\n<kind>bash</kind>\n<status>completed</status>\n</task-notification>",
		display: false,
	},
	assistant(
		t(1),
		[
			text(
				"Most shops hold a mismatched order for a day before flagging it, because settlements often arrive late rather than wrong.",
			),
		],
		other,
	),
	user(t(50), skill),
	assistant(
		t(1),
		[text("`main` is green. I'll bump to 2.14.1 and write the changelog entry for the reconcile fix.")],
		other,
	),
);
// It hangs off the answer the conversation went back to, not off the branch it summarizes.
back[0] = { ...back[0]!, parentId: main.at(-1)!.id };

/** Model and thinking changes, a branch summary, an extension's messages and a skill. */
export const markers: ConversationFixture = {
	id: "markers",
	title: "Model changes, a branch summary, a skill",
	snapshot: snapshot("markers", [...main, ...left, ...back], { model: OTHER_MODEL, thinkingLevel: "low" }),
};
