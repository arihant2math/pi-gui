// The service tier: what leaves for each provider family, where the choice is kept, and what an answer costs.
//
// The three providers are one local server here: it keeps each request's body, answers Gemini with a stream that names
// a tier, and refuses the others, which is enough to see what they were asked.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import type { Api, AssistantMessage, Model } from "@earendil-works/pi-ai";
import { familyOf } from "../../src/host/extensions/service-tier/families.ts";
import type { SessionState } from "../../src/protocol/session.ts";
import { says, startHost, type TestHost } from "./harness.ts";

type Body = Record<string, unknown>;

/** The stand-in for the providers. `geminiTier` is the tier Gemini's next answer says it was served at. */
async function startProviders() {
	const bodies: Body[] = [];
	const provider = { url: "", bodies, geminiTier: "priority", close: () => server.close() };
	const server = createServer((request, response) => {
		let text = "";
		request.on("data", (chunk) => {
			text += chunk;
		});
		request.on("end", () => {
			bodies.push(JSON.parse(text));
			if (!request.url?.includes("streamGenerateContent")) {
				response.writeHead(400, { "content-type": "application/json" });
				response.end(JSON.stringify({ error: { type: "invalid_request_error", message: "Refused." } }));
				return;
			}
			const chunk = {
				candidates: [{ content: { role: "model", parts: [{ text: "Hello." }] }, finishReason: "STOP" }],
				usageMetadata: {
					promptTokenCount: 1000,
					candidatesTokenCount: 100,
					totalTokenCount: 1100,
					serviceTier: provider.geminiTier,
				},
			};
			response.writeHead(200, { "content-type": "text/event-stream" });
			response.end(`data: ${JSON.stringify(chunk)}\n\n`);
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	provider.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	return provider;
}

/** A pi home whose providers are the stand-in, with `settings` as the person's. */
function home(url: string, settings: Record<string, unknown>) {
	const cost = { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 0 };
	const models = (...ids: string[]) => ({ baseUrl: url, apiKey: "test", models: ids.map((id) => ({ id, cost })) });
	return ({ agentDir }: { agentDir: string }) => {
		writeFileSync(join(agentDir, "settings.json"), JSON.stringify({ retry: { enabled: false }, ...settings }));
		writeFileSync(
			join(agentDir, "models.json"),
			JSON.stringify({
				providers: {
					openai: models("gpt-6.2-sol", "gpt-6-luna", "gpt-4.1"),
					google: models("gemini-4-neon", "gemini-3.5-flash"),
					anthropic: models("claude-opus-5-5", "claude-sonnet-5-5"),
				},
			}),
		);
	};
}

async function tierOf(host: TestHost, provider: string, id: string): Promise<SessionState["serviceTier"]> {
	await host.request("session.setModel", { provider, id, persist: false });
	return (await host.request("session.snapshot", {})).state.serviceTier;
}

/** Send a prompt and wait for the run's end. */
async function ask(host: TestHost): Promise<void> {
	await host.request("session.prompt", { text: "Hi" });
	await host.agent("agent_settled");
}

const OWNERS = { "pi-codex-fast": { enabled: true, mode: "fast" }, "gemini-priority": { enabled: true } };

test("a request asks for the chosen tier where the model offers it, and for none where it doesn't", async () => {
	const providers = await startProviders();
	const host = await startHost({
		prepare: home(providers.url, {
			...OWNERS,
			"pi-codex-fast": { mode: "ultrafast" },
			"anthropic-fast": { enabled: true },
		}),
	});
	const sent = async (provider: string, id: string) => {
		const tier = await tierOf(host, provider, id);
		await ask(host);
		return { tier, body: providers.bodies.at(-1) as Body };
	};
	try {
		const ultrafast = await sent("openai", "gpt-6.2-sol");
		assert.deepEqual(
			ultrafast.tier.options.map((option) => option.id),
			["standard", "fast", "ultrafast"],
		);
		assert.equal(ultrafast.tier.selected, "ultrafast");
		assert.equal(ultrafast.body.service_tier, "ultrafast");

		const fastOnly = await sent("openai", "gpt-6-luna");
		assert.equal(fastOnly.tier.selected, "standard", "Ultrafast is not offered, so nothing is asked");
		assert.equal("service_tier" in fastOnly.body, false);

		const none = await sent("openai", "gpt-4.1");
		assert.deepEqual(none.tier, { options: [], selected: "", served: undefined });
		assert.equal("service_tier" in none.body, false);

		const priority = await sent("google", "gemini-4-neon");
		assert.equal(priority.tier.selected, "priority");
		assert.equal(priority.body.serviceTier, "priority", "where Google's client puts `config.serviceTier`");
		const flash = await sent("google", "gemini-3.5-flash");
		assert.deepEqual(flash.tier.options, []);
		assert.equal("serviceTier" in flash.body, false);

		const fast = await sent("anthropic", "claude-opus-5-5");
		assert.deepEqual(fast.tier.options.at(-1), { id: "fast", label: "Fast", note: "2× the price" });
		assert.equal(fast.tier.selected, "fast");
		assert.equal(fast.body.speed, "fast");
		const sonnet = await sent("anthropic", "claude-sonnet-5-5");
		assert.deepEqual(sonnet.tier.options, []);
		assert.equal("speed" in sonnet.body, false);
	} finally {
		await host.stop();
		providers.close();
	}
});

test("a choice is kept in pi's settings and, for OpenAI, in the session", async () => {
	const providers = await startProviders();
	const other = { theme: "dark" };
	const host = await startHost({ replies: [says("Hello.")], prepare: home(providers.url, { ...OWNERS, ...other }) });
	const settings = () => JSON.parse(readFileSync(join(host.agentDir, "settings.json"), "utf8"));
	let session = "";
	try {
		// The session's file is written with its first answer.
		await ask(host);
		assert.equal((await tierOf(host, "google", "gemini-4-neon")).selected, "priority", "as the settings say");
		assert.equal((await tierOf(host, "anthropic", "claude-opus-5-5")).selected, "standard");
		assert.equal((await tierOf(host, "openai", "gpt-6.2-sol")).selected, "fast");

		await host.request("session.setServiceTier", { tier: "ultrafast" });
		const snapshot = await host.request("session.snapshot", {});
		assert.equal(snapshot.state.serviceTier.selected, "ultrafast");
		const entry = snapshot.entries.at(-1);
		assert.deepEqual(
			entry?.type === "custom" && [entry.customType, entry.data],
			["pi-codex-fast", "ultrafast"],
			"as pi-codex-fast writes it",
		);
		assert.deepEqual(settings()["pi-codex-fast"], { enabled: true, mode: "ultrafast" });
		assert.equal(settings().theme, "dark", "the rest of the file stays");

		await assert.rejects(host.request("session.setServiceTier", { tier: "priority" }), /doesn't offer/);

		await tierOf(host, "google", "gemini-4-neon");
		await host.request("session.setServiceTier", { tier: "standard" });
		assert.deepEqual(settings()["gemini-priority"], { enabled: false });
		await tierOf(host, "anthropic", "claude-opus-5-5");
		await host.request("session.setServiceTier", { tier: "fast" });
		assert.deepEqual(settings()["anthropic-fast"], { enabled: true });
		session = readFileSync(host.ready.file ?? (await host.request("session.snapshot", {})).file ?? "", "utf8");
	} finally {
		await host.stop();
	}

	// The session opened again, as the terminal would: its own mode wins over the settings.
	const again = await startHost({
		start: (cwd) => ({ kind: "open", file: join(cwd, "session.jsonl") }),
		prepare: (dirs) => {
			home(providers.url, { "pi-codex-fast": { mode: "off" } })(dirs);
			writeFileSync(join(dirs.cwd, "session.jsonl"), session);
		},
	});
	try {
		assert.equal((await tierOf(again, "openai", "gpt-6.2-sol")).selected, "ultrafast");
	} finally {
		await again.stop();
		providers.close();
	}
});

test("a Gemini answer costs 1.8 times as much only when it was served at priority", async () => {
	const providers = await startProviders();
	const host = await startHost({ prepare: home(providers.url, OWNERS) });
	const answer = async (served: string) => {
		providers.geminiTier = served;
		await host.request("session.prompt", { text: "Hi" });
		for (;;) {
			const { message } = await host.agent("message_end");
			if (message.role === "assistant") return (message as AssistantMessage).usage.cost;
		}
	};
	try {
		await tierOf(host, "google", "gemini-4-neon");
		const standard = (1000 * 3 + 100 * 15) / 1_000_000;

		const priority = await answer("priority");
		assert.ok(Math.abs(priority.total - standard * 1.8) < 1e-12, `${priority.total}`);
		assert.ok(Math.abs(priority.input - 0.003 * 1.8) < 1e-12);
		await host.agent("agent_settled");
		assert.equal((await host.request("session.snapshot", {})).state.serviceTier.served, "priority");

		const lower = await answer("standard");
		assert.ok(Math.abs(lower.total - standard) < 1e-12, `${lower.total}`);
		await host.agent("agent_settled");
		const { serviceTier } = (await host.request("session.snapshot", {})).state;
		assert.deepEqual([serviceTier.selected, serviceTier.served], ["priority", "standard"]);
	} finally {
		await host.stop();
		providers.close();
	}
});

test("an answer is priced for the tier it was served at, once", () => {
	const served = (provider: string, api: string, id: string, asked: "fast" | "ultrafast", event: unknown) => {
		const model = { provider, api, id } as Model<Api>;
		return familyOf(model)?.served(event, asked, model);
	};
	const completed = (tier: string) => ({ type: "response.completed", response: { service_tier: tier } });

	// pi multiplies an answer OpenAI calls "priority" itself; Ultrafast it knows nothing of.
	assert.deepEqual(served("openai", "openai-responses", "gpt-6.1-sol", "fast", completed("priority")), {
		tier: "fast",
		factor: 1,
	});
	assert.deepEqual(served("openai", "openai-responses", "gpt-6.1-sol", "ultrafast", completed("ultrafast")), {
		tier: "ultrafast",
		factor: 6,
	});
	// The API served and billed it as standard after all.
	assert.deepEqual(served("openai", "openai-responses", "gpt-6.1-sol", "fast", completed("default")), {
		tier: "standard",
		factor: 1,
	});
	// Codex calls every answer "default": what was asked stands, and pi has priced nothing.
	assert.deepEqual(served("openai-codex", "openai-codex-responses", "gpt-6-luna", "fast", completed("default")), {
		tier: "fast",
		factor: 2,
	});
	assert.equal(
		served("openai", "openai-responses", "gpt-6.1-sol", "fast", { type: "response.created", response: {} }),
		undefined,
	);

	// Claude Opus 5's fast mode is a research preview behind a beta flag; the others need none.
	const opus = { provider: "anthropic", api: "anthropic-messages", id: "claude-opus-5" } as Model<Api>;
	assert.deepEqual(familyOf(opus)?.ask({ betas: ["oauth-2025-04-20"] }, "fast", opus), {
		betas: ["oauth-2025-04-20", "fast-mode-2026-02-01"],
		speed: "fast",
	});

	const started = (speed: string) => ({
		type: "message_start",
		message: { usage: { speed, service_tier: "standard" } },
	});
	assert.deepEqual(served("anthropic", "anthropic-messages", "claude-opus-5-5", "fast", started("fast")), {
		tier: "fast",
		factor: 2,
	});
	assert.deepEqual(served("anthropic", "anthropic-messages", "claude-opus-5-5", "fast", started("standard")), {
		tier: "standard",
		factor: 1,
	});
});
