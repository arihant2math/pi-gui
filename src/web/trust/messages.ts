// The words of project trust: the question a session asks, the command that saves a decision, and the notice of a
// folder that isn't trusted.

/** Every string of this area, by key. */
export const messages = {
	/** What trusting a folder means, in one sentence. */
	meaning: "Trusting it loads the folder's own Pi settings, skills, prompts and MCP servers.",
	trust: "Trust this folder",
	trustParent: (folder: string) => `Trust every folder in ${folder}`,
	trustOnce: "Trust it for this session only",
	distrust: "Don't trust it",
	distrustOnce: "Don't trust it for this session only",

	command: "Trust this folder…",
	chip: "Trust",
	placeholder: "Trust this folder?",
	saved: "Saved. The folder's open sessions take it too, a working one once its run ends.",
	trustHint: "Loads its own Pi settings, skills, prompts and MCP servers",
	parentHint: "Also for the folders beside it",
	distrustHint: "Loads none of them",

	notTrusted: "Not trusted",
	notTrustedName: "This folder isn't trusted",
	notTrustedText: "Its own Pi settings, skills, prompts and MCP servers aren't loaded.",

	row: "This folder",
	rowHint:
		"Its own Pi settings, skills, prompts and MCP servers load only while it's trusted. The folder's open sessions take a change too, a working one once its run ends.",
	rowTrust: "Trusted",
	rowDistrust: "Not trusted",
	/** `folder` is the parent's own name: the pick's sheet on a phone has room for little more. */
	rowParent: (folder: string) => `Trusted with all of ${folder}`,
	notDecided: "Not decided",
	trustedWith: (folder: string) => `Trusted with ${folder}`,
	notTrustedWith: (folder: string) => `Not trusted with ${folder}`,
};
