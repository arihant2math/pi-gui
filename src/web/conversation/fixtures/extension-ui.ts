// What extensions put around the composer: two statuses, a widget above the editor and one below, and their own
// words for "working" and for a thought behind a run's line.

import { activity, ago, assistant, clock, entries, snapshot, system, text, thinking, user } from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock(ago(44));

/** A session with extension statuses, widgets and a working message. */
export const extensionUi: ConversationFixture = {
	id: "extension-ui",
	title: "Extension statuses and widgets",
	snapshot: snapshot(
		"extension-ui",
		entries(
			system(t(0)),
			user(t(0), "Is the staging deploy done?"),
			assistant(t(1), [
				thinking("The deploy log is the place to look."),
				text("Not yet. The deploy job is at the migration step."),
			]),
			user(t(30), "Tell me when it is."),
		),
		{
			activity: activity({ running: true }),
			ui: {
				statuses: {
					"sub-bar": {
						text: "5h 42% · wk 18%",
						html: '<span style="opacity:0.6">5h</span> 42% · <span style="opacity:0.6">wk</span> 18%',
					},
					deploy: {
						text: "staging: migrating",
						html: 'staging: <span style="color:var(--ansi-3,#e5e510)">migrating</span>',
					},
				},
				widgets: [
					{
						key: "todo",
						placement: "aboveEditor",
						lines: [
							{ text: "✓ Build the image", html: '<span style="opacity:0.6">&#10003; Build the image</span>' },
							{ text: "• Run migrations", html: '<span style="font-weight:bold">&#8226; Run migrations</span>' },
							{ text: "  Switch traffic", html: "  Switch traffic" },
						],
					},
					{
						key: "deploy-log",
						placement: "belowEditor",
						lines: [
							{ text: "0042_order_currency.sql … 18,204 rows", html: "0042_order_currency.sql … 18,204 rows" },
						],
					},
				],
				title: "webshop: staging deploy",
				workingMessage: "Watching the deploy…",
				workingVisible: true,
				hiddenThinkingLabel: "Pondering",
			},
		},
	),
};
