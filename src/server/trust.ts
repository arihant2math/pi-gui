// Whether pi loads a project's own settings and resources: the person's saved decisions, then pi's defaults.

import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { hasTrustRequiringProjectResources, ProjectTrustStore, SettingsManager } from "@earendil-works/pi-coding-agent";

/** The trust decisions for project folders. */
export class Trust {
	private readonly agentDir: string;
	private readonly store: ProjectTrustStore;
	/** Decisions the person made for this run only. */
	private readonly once = new Map<string, boolean>();

	constructor(agentDir: string) {
		this.agentDir = agentDir;
		this.store = new ProjectTrustStore(agentDir);
	}

	/** The decision that holds for a folder as pi resolves it, or nothing when the person has to be asked. */
	decision(cwd: string): boolean | undefined {
		const decided = this.store.get(cwd) ?? this.once.get(resolve(cwd));
		if (decided !== undefined) return decided;
		if (!hasTrustRequiringProjectResources(cwd)) return true;
		const settings = SettingsManager.create(homedir(), this.agentDir, { projectTrusted: false });
		const byDefault = settings.getDefaultProjectTrust();
		return byDefault === "ask" ? undefined : byDefault === "always";
	}

	/** Record a decision: saved for good, for the folder or its parent, or kept for the folder for this run. */
	set(cwd: string, trusted: boolean, remember: boolean, parent: boolean): void {
		if (remember) this.store.set(parent ? dirname(resolve(cwd)) : cwd, trusted);
		else this.once.set(resolve(cwd), trusted);
	}
}
