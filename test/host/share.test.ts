// Where a session is shared: pi's setting and sign-in decide unless told otherwise, and Radius never turns into a gist.

import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, type TestContext, test } from "node:test";
import { type AgentSession, SessionManager } from "@earendil-works/pi-coding-agent";
import { share } from "../../src/host/share.ts";

const bin = mkdtempSync(join(tmpdir(), "pi-gui-share-"));
const path = process.env.PATH;
const GIST = { url: "https://pi.dev/session/#abc123", destination: "gist" };

before(() => {
	writeFileSync(join(bin, "gh"), "#!/bin/sh\necho https://gist.github.com/someone/abc123\n");
	chmodSync(join(bin, "gh"), 0o755);
	process.env.PATH = `${bin}:${path}`;
	delete process.env.PI_SHARE_VIEWER_URL;
});

after(() => {
	process.env.PATH = path;
	rmSync(bin, { recursive: true, force: true });
});

/** As much of a session as sharing reads, its setting being `set`, signed in to Radius with `token`. */
function sessionOf(set: "auto" | "gist" | "radius", token?: string): AgentSession {
	return {
		sessionManager: SessionManager.inMemory("/project"),
		settingsManager: { getSessionShareDestination: () => set },
		modelRuntime: { getAuth: async () => (token === undefined ? undefined : { auth: { apiKey: token } }) },
		state: { systemPrompt: "Be brief.", tools: [] },
		exportToHtml: async (file: string) => {
			writeFileSync(file, "<html></html>");
			return file;
		},
	} as unknown as AgentSession;
}

/** Answers every request in place of Radius; the answer lists what it was sent. */
function radius(t: TestContext, status: number, answer: unknown): { url: URL; init: RequestInit }[] {
	const sent: { url: URL; init: RequestInit }[] = [];
	t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
		sent.push({ url, init });
		return Response.json(answer, { status });
	});
	return sent;
}

test("auto is Radius when signed in, for the organization, with the system prompt for its viewer", async (t) => {
	const sent = radius(t, 200, { artifact: { canonical_url: "https://radius.pi.dev/a/1" } });
	assert.deepEqual(await share(sessionOf("auto", "secret"), {}), {
		url: "https://radius.pi.dev/a/1",
		destination: "radius",
	});
	const [{ url, init }] = sent as [(typeof sent)[0]];
	assert.equal(url.origin + url.pathname, "https://radius.pi.dev/v1/artifacts");
	assert.equal(url.searchParams.get("visibility"), "organization");
	assert.equal(new Headers(init.headers).get("authorization"), "Bearer secret");
	const lines = String(init.body)
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line));
	assert.equal(lines[0].type, "session");
	assert.equal(lines.at(-1).data.systemPrompt, "Be brief.");

	await share(sessionOf("gist", "secret"), { destination: "radius", visibility: "public" });
	assert.equal(sent[1]?.url.searchParams.get("visibility"), "public");
});

test("a gist is made when asked for, when set, and for auto without a sign-in", async (t) => {
	const sent = radius(t, 200, {});
	assert.deepEqual(await share(sessionOf("auto"), {}), GIST);
	assert.deepEqual(await share(sessionOf("gist", "secret"), {}), GIST);
	assert.deepEqual(await share(sessionOf("radius", "secret"), { destination: "gist" }), GIST);
	assert.equal(sent.length, 0);
});

test("Radius that can't take the session says why, and no gist is made instead", async (t) => {
	radius(t, 413, { error: "Too large." });
	await assert.rejects(share(sessionOf("auto", "secret"), {}), /Radius didn't take the session: Too large\./);
	await assert.rejects(share(sessionOf("radius"), {}), /not signed in to Radius/);
});
