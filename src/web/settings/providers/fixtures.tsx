// The Providers section's fixtures: the list with every way of being signed in, loading and failed, and a server that
// plays a sign-in per provider, so every step of the sheet can be driven: Radius's account opens a page and waits
// for a pasted code (which pi stops asking for after a while: the browser came back); Anthropic's API key asks a
// secret and ends with a default model; GitHub Copilot asks a text, then shows a device code; xAI says something
// with a link, asks a choice, and fails.

import { useState } from "react";
import type { LoginEvent, ProviderInfo } from "../../../protocol/methods.ts";
import type { UiRequest } from "../../../protocol/session.ts";
import { type Answers, type FakeServer, fails } from "../../fixtures/fake-server.ts";
import { defineFixture } from "../../fixtures/fixtures.ts";
import { FixtureWorld } from "../../fixtures/world.tsx";
import { INFO, MODELS, PROVIDERS } from "../../models/fixture-data.ts";
import { SettingsModal } from "../settings-modal.tsx";

const ask = (id: string, title: string, secret = false, placeholder?: string): LoginEvent => ({
	type: "prompt",
	request: { id, timeoutAt: undefined, kind: "input", title, placeholder, secret },
});

const choice: UiRequest = {
	id: "plan",
	timeoutAt: undefined,
	kind: "select",
	title: "Which plan does this account have?",
	options: ["SuperGrok", "X Premium+"],
};

const OPUS = { provider: "anthropic", id: "claude-opus-5-5", name: "Claude Opus 5.5" };
const done = (error?: string): LoginEvent => ({ type: "done", error });

/** What a sign-in plays: its first steps, and what follows each answer by the question's id. */
interface Script {
	first: LoginEvent[];
	after: Record<string, LoginEvent[]>;
	/** Steps that come by themselves a while after the first. */
	later?: LoginEvent[];
}

const SCRIPTS: Record<string, Script> = {
	"radius oauth": {
		first: [
			{
				type: "auth_url",
				url: "https://radius.example.invalid/oauth/authorize?client_id=pi&state=4f2a",
				instructions: undefined,
			},
			{ type: "progress", message: "Waiting for the browser…" },
			ask(
				"code",
				"If the browser can't get back here, paste the address it ended on",
				false,
				"http://localhost:53692/callback?code=…",
			),
		],
		after: { code: [{ type: "progress", message: "Exchanging the code…" }, done()] },
		later: [{ type: "prompt_dismiss", id: "code" }, { type: "progress", message: "Exchanging the code…" }, done()],
	},
	"anthropic api_key": {
		first: [ask("key", "Enter Anthropic API key", true)],
		after: {
			key: [
				{
					type: "done",
					error: undefined,
					model: { ...OPUS, reasoning: true, images: true, contextWindow: 200_000 },
				},
			],
		},
	},
	"github-copilot oauth": {
		first: [ask("domain", "GitHub Enterprise URL or domain (blank for github.com)", false, "company.ghe.com")],
		after: {
			domain: [
				{ type: "device_code", url: "https://github.example.invalid/login/device", code: "WDJB-MJHT" },
				{ type: "progress", message: "Waiting for authentication…" },
			],
		},
	},
	"xai oauth": {
		first: [
			{
				type: "info",
				message: "Grok needs a SuperGrok or X Premium+ plan.",
				links: [{ label: "Compare the plans", url: "https://x.example.invalid/plans" }],
			},
			{ type: "prompt", request: choice },
		],
		after: { plan: [done("The account has no plan that includes Grok")] },
	},
};

const STEP_MS = 150;
/** How long pi waits in the fixture before the browser "comes back". */
const LATER_MS = 6000;

/** The section over a server that plays `SCRIPTS`; a sign-in that ends well signs its provider in. */
function Section() {
	const [world] = useState(() => {
		let providers: ProviderInfo[] = PROVIDERS;
		let server: FakeServer | undefined;
		let flows = 0;
		const going = new Map<
			string,
			{ script: Script; provider: string; method: "oauth" | "api_key"; timer?: number }
		>();
		const play = (flow: string, events: LoginEvent[]) => {
			events.forEach((event, at) => {
				setTimeout(
					() => {
						const now = going.get(flow);
						if (now === undefined) return;
						server?.push("global.login", { flow, event });
						if (event.type !== "done") return;
						going.delete(flow);
						if (event.error !== undefined) return;
						providers = providers.map((each) =>
							each.id === now.provider ? { ...each, auth: now.method, stale: false } : each,
						);
						server?.push("global.changed", { what: "auth" });
					},
					STEP_MS * (at + 1),
				);
			});
		};
		const answers: Answers = {
			"global.info": () => INFO,
			"global.models": () => MODELS,
			"global.providers": () => providers,
			"global.login": ({ provider, method }) => {
				const flow = `flow-${++flows}`;
				// A provider without a script of its own asks for a key and takes any.
				const script = SCRIPTS[`${provider} ${method}`] ?? {
					first: [ask("key", `Enter ${provider} API key`, true)],
					after: { key: [done()] },
				};
				going.set(flow, { script, provider, method });
				play(flow, script.first);
				if (script.later !== undefined) {
					const { later } = script;
					const timer = window.setTimeout(() => play(flow, later), LATER_MS);
					going.set(flow, { script, provider, method, timer });
				}
				return { flow };
			},
			"global.loginRespond": ({ flow, id }) => {
				const now = going.get(flow);
				window.clearTimeout(now?.timer);
				play(flow, now?.script.after[id] ?? []);
				return null;
			},
			"global.loginCancel": ({ flow }) => {
				window.clearTimeout(going.get(flow)?.timer);
				going.delete(flow);
				return null;
			},
			"global.logout": ({ provider }) => {
				providers = providers.map((each) =>
					each.id === provider ? { ...each, auth: "none", stale: false } : each,
				);
				setTimeout(() => server?.push("global.changed", { what: "auth" }));
				return null;
			},
		};
		return {
			answers,
			take: (fake: FakeServer) => {
				server = fake;
			},
		};
	});
	return (
		<FixtureWorld answers={world.answers} href="/?settings=providers">
			{(server) => {
				world.take(server);
				return <SettingsModal />;
			}}
		</FixtureWorld>
	);
}

defineFixture({ id: "settings/providers", render: () => <Section /> });
defineFixture({
	id: "settings/providers loading",
	render: () => (
		<FixtureWorld href="/?settings=providers">
			<SettingsModal />
		</FixtureWorld>
	),
});
defineFixture({
	id: "settings/providers failed",
	render: () => (
		<FixtureWorld answers={{ "global.providers": fails("Couldn't list the providers.") }} href="/?settings=providers">
			<SettingsModal />
		</FixtureWorld>
	),
});
