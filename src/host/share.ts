// Sharing a session the way pi's `/share` does: as an artifact on Radius, or as its HTML export in a secret gist that
// pi's viewer shows. pi's own `shareSession` draws in its terminal, so the choice and the two uploads are made here.

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { DEFAULT_RADIUS_GATEWAY } from "@earendil-works/pi-ai/providers/radius-config";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import type { SessionMethods, ShareVisibility } from "../protocol/methods.ts";
import { exportSessionForShare, getAuthCredential } from "./pi-internal.ts";

type Share = SessionMethods["session.share"];

/**
 * Upload the session and answer the address of its page. Without a `destination` pi's setting decides, whose `auto` is
 * Radius when signed in, else a gist. A failed upload to Radius never becomes a gist, which more people can open.
 */
export async function share(
	session: AgentSession,
	{ destination, visibility = "organization" }: Omit<Share["params"], "session">,
): Promise<Share["result"]> {
	const wanted = destination ?? session.settingsManager.getSessionShareDestination();
	const token = wanted === "gist" ? undefined : await radiusToken(session);
	if (wanted === "radius" && token === undefined) {
		throw new Error("You're not signed in to Radius. Sign in to it in Settings, or share as a GitHub gist.");
	}
	const dir = await mkdtemp(join(tmpdir(), "pi-share-"));
	try {
		return token === undefined
			? { url: await toGist(session, dir), destination: "gist" }
			: { url: await toRadius(session, dir, token, visibility), destination: "radius" };
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

async function radiusToken({ modelRuntime }: AgentSession): Promise<string | undefined> {
	return getAuthCredential(await modelRuntime.getAuth("radius", { minOAuthValidityMs: 5 * 60_000 }));
}

async function toRadius(
	session: AgentSession,
	dir: string,
	token: string,
	visibility: ShareVisibility,
): Promise<string> {
	const file = join(dir, "session.jsonl");
	exportSessionForShare(file, session);
	// The gateway pi's sign-in is for, as in pi: `PI_RADIUS_GATEWAY` doesn't move it.
	const url = new URL("/v1/artifacts", DEFAULT_RADIUS_GATEWAY);
	url.searchParams.set("visibility", visibility);
	url.searchParams.set("title", "Pi session");
	const response = await fetch(url, {
		method: "POST",
		headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-ndjson" },
		body: await readFile(file),
	});
	const answer = (await response.json().catch(() => undefined)) as
		| { artifact?: { canonical_url: string }; error?: string }
		| undefined;
	if (!response.ok || !answer?.artifact) {
		throw new Error(`Radius didn't take the session: ${answer?.error || response.statusText || response.status}`);
	}
	return answer.artifact.canonical_url;
}

async function toGist(session: AgentSession, dir: string): Promise<string> {
	const file = await session.exportToHtml(join(dir, "session.html"));
	const { stdout } = await promisify(execFile)("gh", ["gist", "create", "--public=false", file]).catch(
		(error: NodeJS.ErrnoException & { stderr?: string }) => {
			if (error.code === "ENOENT")
				throw new Error("GitHub CLI (gh) isn't installed. Install it from https://cli.github.com/");
			throw new Error(error.stderr?.trim() || error.message);
		},
	);
	const id = stdout.trim().split("/").pop();
	if (!id) throw new Error("GitHub didn't say where it put the gist.");
	return `${process.env.PI_SHARE_VIEWER_URL || "https://pi.dev/session/"}#${id}`;
}
