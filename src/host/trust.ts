// Whether a folder's own pi resources load: pi's saved decisions, and the question put to the person when there is none.
//
// The rules and the five answers are pi's (its `resolveProjectTrusted` and `getProjectTrustOptions`, which it does not
// export). A folder nobody decided about is never trusted.

import { realpathSync } from "node:fs";
import { dirname } from "node:path";
import { hasTrustRequiringProjectResources, ProjectTrustStore } from "@earendil-works/pi-coding-agent";
import type { TrustAnswer, UiResponse } from "../protocol/session.ts";
import type { UiQuestion } from "./feature.ts";

interface Option {
	answer: TrustAnswer;
	trusted: boolean;
	/** What the answer saves for later sessions; nothing for an answer that holds for this one only. */
	saves: { path: string; decision: boolean | null }[];
}

function options(cwd: string): Option[] {
	const path = realpathSync(cwd);
	const parent = dirname(path);
	const trustParent: Option = {
		answer: "trustParent",
		trusted: true,
		saves: [
			{ path: parent, decision: true },
			{ path, decision: null },
		],
	};
	return [
		{ answer: "trust", trusted: true, saves: [{ path, decision: true }] },
		...(parent === path ? [] : [trustParent]),
		{ answer: "trustOnce", trusted: true, saves: [] },
		{ answer: "distrust", trusted: false, saves: [{ path, decision: false }] },
		{ answer: "distrustOnce", trusted: false, saves: [] },
	];
}

/** The trust decisions of this process: pi's saved ones, and those made for this session only. */
export class Trust {
	private readonly store: ProjectTrustStore;
	private readonly forNow = new Map<string, boolean>();

	constructor(agentDir: string) {
		this.store = new ProjectTrustStore(agentDir);
	}

	/** Whether `cwd` is trusted, or `undefined` when the person has to be asked. `fallback` is pi's `defaultProjectTrust`. */
	decided(cwd: string, fallback: "ask" | "always" | "never"): boolean | undefined {
		const saved = this.forNow.get(cwd) ?? this.store.get(cwd) ?? undefined;
		if (saved !== undefined || !hasTrustRequiringProjectResources(cwd)) return saved ?? true;
		return fallback === "ask" ? undefined : fallback === "always";
	}

	/** Take a decision made elsewhere about `cwd`, for this process only. */
	assume(cwd: string, trusted: boolean): void {
		this.forNow.set(cwd, trusted);
	}

	/** Ask the person whether to trust `cwd` and keep the answer. No answer is no trust, for this session. */
	async ask(cwd: string, ask: (question: UiQuestion) => Promise<UiResponse>): Promise<boolean> {
		const choices = options(cwd);
		const parent = choices.find((choice) => choice.answer === "trustParent")?.saves[0]?.path;
		// Marked as the trust question, so the page words it and its answers itself (web/trust). The folder is named
		// as pi saves it: by its real path.
		const response = await ask({
			kind: "select",
			title: "Trust this folder?",
			options: choices.map((choice) => choice.answer),
			trust: { folder: realpathSync(cwd), parent },
		});
		const chosen = response.kind === "value" ? choices.find((choice) => choice.answer === response.value) : undefined;
		if (chosen && chosen.saves.length > 0) this.store.setMany(chosen.saves);
		this.forNow.set(cwd, chosen?.trusted ?? false);
		return chosen?.trusted ?? false;
	}
}
