// Where the tier chosen for each provider family is kept: in pi's settings, under the keys the terminal's extensions
// read (`pi-codex-fast`, `gemini-priority`) and one more of the same kind for Anthropic, so both front ends agree.
// OpenAI's is also kept per session, as pi-codex-fast keeps it: a custom entry whose data is the mode.

import {
	type AgentSession,
	getAgentDir,
	type SessionEntry,
	type SettingsManager,
} from "@earendil-works/pi-coding-agent";
import { writeSetting } from "../../settings-file.ts";
import { asObject, type FamilyId, type Tier } from "./families.ts";

/** `{ mode: "off" | "fast" | "ultrafast" }`, or the older `{ enabled }`; also the type of the session's entries. */
const CODEX_FAST = "pi-codex-fast";
/** `{ enabled }` */
const GEMINI_PRIORITY = "gemini-priority";
/** `{ enabled }` */
const ANTHROPIC_FAST = "anthropic-fast";

/** The tier chosen for each family. */
export type Choice = Record<FamilyId, Tier>;

function codexMode(value: unknown): Tier | undefined {
	if (value === "off") return "standard";
	if (value === "fast" || value === "ultrafast") return value;
	return undefined;
}

/** pi's settings, read by the keys pi itself has no name for. */
type Settings = Record<string, unknown>;

function enabled(settings: Settings, key: string): boolean | undefined {
	const value = asObject(settings[key])?.enabled;
	return typeof value === "boolean" ? value : undefined;
}

/** The choice a session starts with: what its own entries say for OpenAI, else what the settings say. */
export function readChoice(settings: Settings, entries: SessionEntry[]): Choice {
	const entry = entries.findLast((each) => each.type === "custom" && each.customType === CODEX_FAST);
	const codex = asObject(settings[CODEX_FAST]);
	return {
		openai:
			(entry?.type === "custom" ? codexMode(entry.data) : undefined) ??
			codexMode(codex?.mode) ??
			(enabled(settings, CODEX_FAST) ? "fast" : "standard"),
		google: enabled(settings, GEMINI_PRIORITY) ? "priority" : "standard",
		anthropic: enabled(settings, ANTHROPIC_FAST) ? "fast" : "standard",
	};
}

/** Set one field of a key of the person's settings, and have the session's own settings read it. */
async function save(manager: SettingsManager, key: string, field: string, value: unknown): Promise<void> {
	writeSetting(getAgentDir(), undefined, `${key}.${field}`, value);
	await manager.reload();
}

/** Keep `tier` as the choice for `family`: for sessions to come, and for this one where the terminal looks for it. */
export async function writeChoice(session: AgentSession, family: FamilyId, tier: Tier): Promise<void> {
	const settings = session.settingsManager;
	switch (family) {
		case "openai": {
			const mode = tier === "standard" ? "off" : tier;
			await save(settings, CODEX_FAST, "mode", mode);
			session.sessionManager.appendCustomEntry(CODEX_FAST, mode);
			return;
		}
		case "google":
			return save(settings, GEMINI_PRIORITY, "enabled", tier === "priority");
		case "anthropic":
			return save(settings, ANTHROPIC_FAST, "enabled", tier === "fast");
	}
}
