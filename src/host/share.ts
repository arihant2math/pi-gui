// Sharing a session the way pi's `/share` does through GitHub: the HTML export goes into a secret gist that pi's
// viewer shows. pi's other destination, a Radius artifact, is built from code pi does not export.

import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { AgentSession } from "@earendil-works/pi-coding-agent";

/** Upload the session and answer the address of its page. */
export async function share(session: AgentSession): Promise<string> {
	if (session.settingsManager.getSessionShareDestination() === "radius") {
		throw new Error("Sharing to Radius isn't available here. Set the share destination to GitHub gist in Settings.");
	}
	const dir = await mkdtemp(join(tmpdir(), "pi-share-"));
	try {
		const file = await session.exportToHtml(join(dir, "session.html"));
		const { stdout } = await promisify(execFile)("gh", ["gist", "create", "--public=false", file]);
		const id = stdout.trim().split("/").pop();
		if (!id) throw new Error("GitHub didn't say where it put the gist.");
		return `${process.env.PI_SHARE_VIEWER_URL || "https://pi.dev/session/"}#${id}`;
	} catch (error) {
		const failure = error as NodeJS.ErrnoException & { stderr?: string };
		if (failure.code === "ENOENT")
			throw new Error("GitHub CLI (gh) isn't installed. Install it from https://cli.github.com/");
		throw new Error(failure.stderr?.trim() || failure.message);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}
