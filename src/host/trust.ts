// Whether a folder's own pi resources load: pi's saved decisions, those made for one session only, and the question
// put to the person when there is none. The server's Settings and every host decide with this one module.
//
// The rules and the five answers are pi's (its `resolveProjectTrusted` and `getProjectTrustOptions`, which it does not
// export), but for one: a saved decision comes before one made for a session only, so that a decision changed in
// Settings holds in the sessions that are open. A folder nobody decided about is never trusted.

import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";
import { hasTrustRequiringProjectResources, ProjectTrustStore, SettingsManager } from "@earendil-works/pi-coding-agent";
import type { TrustAnswer, UiResponse } from "../protocol/session.ts";
import type { UiQuestion } from "./feature.ts";

/** What each answer decides, and for which folder it is saved; an answer that saves nothing holds for the session only. */
const ANSWERS: { answer: TrustAnswer; trusted: boolean; saves: "folder" | "parent" | undefined }[] = [
	{ answer: "trust", trusted: true, saves: "folder" },
	{ answer: "trustParent", trusted: true, saves: "parent" },
	{ answer: "trustOnce", trusted: true, saves: undefined },
	{ answer: "distrust", trusted: false, saves: "folder" },
	{ answer: "distrustOnce", trusted: false, saves: undefined },
];

/** The trust decisions of this process: pi's saved ones, and those made for this session only. */
export class Trust {
	private readonly agentDir: string;
	private readonly store: ProjectTrustStore;
	private readonly forNow = new Map<string, boolean>();

	constructor(agentDir: string) {
		this.agentDir = agentDir;
		this.store = new ProjectTrustStore(agentDir);
	}

	/** Whether `cwd` is trusted, or `undefined` when the person has to be asked. */
	decided(cwd: string): boolean | undefined {
		const decided = this.store.get(cwd) ?? this.forNow.get(cwd);
		if (decided !== undefined || !hasTrustRequiringProjectResources(cwd)) return decided ?? true;
		// pi's `defaultProjectTrust` is the person's own setting; a project's cannot answer for itself.
		const settings = SettingsManager.create(homedir(), this.agentDir, { projectTrusted: false });
		const fallback = settings.getDefaultProjectTrust();
		return fallback === "ask" ? undefined : fallback === "always";
	}

	/** The saved decision that holds for a folder: its own, or the nearest one of a folder above it. */
	saved(cwd: string): { path: string; trusted: boolean; own: boolean } | undefined {
		const entry = this.store.getEntry(cwd);
		return entry ? { path: entry.path, trusted: entry.decision, own: entry.path === realpathSync(cwd) } : undefined;
	}

	/** Whether a folder has pi resources of its own, which is what trust decides about. */
	hasResources(cwd: string): boolean {
		return hasTrustRequiringProjectResources(cwd);
	}

	/** Save a decision for good: for `cwd`, or with `parent` for the folder above it. pi saves a folder by its real path. */
	save(cwd: string, trusted: boolean, parent: boolean): void {
		const path = realpathSync(cwd);
		// A decision for the parent replaces the folder's own: the nearest saved one is the one that holds.
		if (parent)
			this.store.setMany([
				{ path: dirname(path), decision: trusted },
				{ path, decision: null },
			]);
		else this.store.set(path, trusted);
	}

	/** Take a decision made elsewhere about `cwd`, for this process only. */
	assume(cwd: string, trusted: boolean): void {
		this.forNow.set(cwd, trusted);
	}

	/**
	 * Ask the person whether to trust `cwd` and keep the answer. No answer is no trust, for this session. Whether the
	 * answer was saved, and so decides for other sessions too.
	 */
	async ask(cwd: string, ask: (question: UiQuestion) => Promise<UiResponse>): Promise<boolean> {
		const folder = realpathSync(cwd);
		const parent = dirname(folder) === folder ? undefined : dirname(folder);
		const choices = ANSWERS.filter(({ saves }) => saves !== "parent" || parent !== undefined);
		// Marked as the trust question, so the page words it and its answers itself (web/trust). The folder is named
		// as pi saves it: by its real path.
		const response = await ask({
			kind: "select",
			title: "Trust this folder?",
			options: choices.map((choice) => choice.answer),
			trust: { folder, parent },
		});
		const chosen = response.kind === "value" ? choices.find((choice) => choice.answer === response.value) : undefined;
		if (chosen?.saves) this.save(cwd, chosen.trusted, chosen.saves === "parent");
		this.forNow.set(cwd, chosen?.trusted ?? false);
		return chosen?.saves !== undefined;
	}
}
