// Whether pi loads a project's own settings and resources: the person's saved decisions, then pi's defaults.

import { realpathSync } from "node:fs";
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

	/** The saved decision that holds for a folder: its own, or the nearest one of a folder above it. */
	saved(cwd: string): { path: string; trusted: boolean; own: boolean } | undefined {
		const entry = this.store.getEntry(cwd);
		// pi saves a folder by its real path.
		return entry ? { path: entry.path, trusted: entry.decision, own: entry.path === realpathSync(cwd) } : undefined;
	}

	/** Whether a folder has pi resources of its own, which is what trust decides about. */
	hasResources(cwd: string): boolean {
		return hasTrustRequiringProjectResources(cwd);
	}

	/** Record a decision: saved for good, for the folder or its parent, or kept for the folder for this run. */
	set(cwd: string, trusted: boolean, remember: boolean, parent: boolean): void {
		if (!remember) this.once.set(resolve(cwd), trusted);
		// A decision for the parent replaces the folder's own, as in pi: the nearest saved one is the one that holds.
		else if (parent)
			this.store.setMany([
				{ path: dirname(resolve(cwd)), decision: trusted },
				{ path: cwd, decision: null },
			]);
		else this.store.set(cwd, trusted);
	}
}
