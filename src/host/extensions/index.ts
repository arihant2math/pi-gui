// The locked extension set: the only extensions a session of pi-gui loads, fixed here in code.
//
// Nothing the person installed or a project brings is loaded as an extension; skills, prompts, themes and context
// files still come from pi's settings and packages. A feature adds its folder and one line to `features`.

import { dirname, join, relative } from "node:path";
import {
	createMcpExtension,
	createToolSearchExtension,
	DefaultPackageManager,
	type DefaultResourceLoader,
	type InlineExtension,
	type SettingsManager,
} from "@earendil-works/pi-coding-agent";
import type { Feature } from "../feature.ts";
import { btw } from "./btw/index.ts";
import { codemode } from "./codemode/index.ts";
import { extraUsage } from "./extra-usage/index.ts";
import { gui } from "./gui/index.ts";
import { guiTransport } from "./gui/transport.ts";
import { mcp, mcpOptions } from "./mcp/index.ts";
import { serviceTier } from "./service-tier/index.ts";
import { subagents } from "./subagents/index.ts";
import { tokenSpeed } from "./token-speed/index.ts";

/** The built-in features, in the order their extensions load. */
export const features: Feature[] = [codemode, subagents, serviceTier, tokenSpeed, gui, btw, mcp, extraUsage];

/** pi's own extensions that load with the set, by the names pi's `extensions` setting switches them off with (`-builtin:mcp`). */
const PI_BUILTIN = {
	"tool-search": { title: "Tool search", create: createToolSearchExtension },
	mcp: { title: "MCP servers", create: () => createMcpExtension({ createTransport: guiTransport, ...mcpOptions }) },
};

/** Packages of the person's pi install whose extensions load unchanged, where pi's settings have them on. */
const ALLOWED_PACKAGES = ["pi-web-access", "pi-ghostty"];

/** Single extensions that load out of a package the person's settings name by its folder; its others stay out. */
const ALLOWED_FILES = [{ name: "fuel-meter", file: join("pip", "fuel-meter", "index.ts") }];

// pi installs the packages its settings name when they are missing, as it resolves them. pi-gui only uses what pi has
// installed, so a missing package is skipped, as pi skips it offline. The resource loader has no option for this; the
// package manager it calls does.
const resolvePackages = DefaultPackageManager.prototype.resolve;
DefaultPackageManager.prototype.resolve = function (onMissing) {
	return resolvePackages.call(this, onMissing ?? (async () => "skip"));
};

/** What of the set a folder's settings decide: pi's built-in extensions that are on, and the allowed packages' files. */
interface Chosen {
	builtin: (keyof typeof PI_BUILTIN)[];
	packages: { name: string; folder: string; files: string[] }[];
}

/**
 * Ask pi's own package manager which of its built-in extensions and which extension files of the allowed packages
 * load in `cwd`: the person's `-builtin:mcp`, a package taken out of the settings or filtered there, all hold as in pi.
 */
async function choose(cwd: string, agentDir: string, settingsManager: SettingsManager): Promise<Chosen> {
	const names = Object.keys(PI_BUILTIN) as Chosen["builtin"];
	const manager = new DefaultPackageManager({ cwd, agentDir, settingsManager, builtinExtensions: names });
	const on = (await manager.resolve()).extensions.filter(({ enabled }) => enabled);
	const packages = ALLOWED_PACKAGES.map((name) => {
		const folder = join(agentDir, "npm", "node_modules", name);
		const files = on.flatMap(({ path, metadata }) => (metadata.packageRoot === folder ? [path] : []));
		return { name, folder, files };
	});
	const single = ALLOWED_FILES.flatMap(({ name, file }) => {
		const found = on.find(
			({ path, metadata: { scope, packageRoot } }) =>
				scope === "user" && packageRoot !== undefined && relative(dirname(packageRoot), path) === file,
		);
		return found ? [{ name, folder: dirname(found.path), files: [found.path] }] : [];
	});
	return {
		builtin: names.filter((name) => on.some(({ path }) => path === `builtin:${name}`)),
		packages: [...packages.filter(({ files }) => files.length > 0), ...single],
	};
}

type LoaderOptions = ConstructorParameters<typeof DefaultResourceLoader>[0];

/** Loader options under which `extensions`, pi's built-in extensions and the allowed packages load, and no others. */
export async function lockedExtensions(
	cwd: string,
	agentDir: string,
	settingsManager: SettingsManager,
	extensions: InlineExtension[],
): Promise<
	Pick<LoaderOptions, "noExtensions" | "additionalExtensionPaths" | "extensionFactories" | "packageCommandOutput">
> {
	const { builtin, packages } = await choose(cwd, agentDir, settingsManager);
	return {
		noExtensions: true,
		additionalExtensionPaths: packages.flatMap(({ files }) => files),
		extensionFactories: [...extensions, ...builtin.map((name) => PI_BUILTIN[name].create())],
		packageCommandOutput: "capture",
	};
}

/** The set as the page lists it for a folder: pi's, the app's own, and the person's packages by their folders. */
export async function listExtensions(
	cwd: string,
	agentDir: string,
	settingsManager: SettingsManager,
): Promise<{ name: string; from: "pi" | "pi-gui" | "person"; path: string | undefined }[]> {
	const { builtin, packages } = await choose(cwd, agentDir, settingsManager);
	return [
		...builtin.map((name) => ({ name: PI_BUILTIN[name].title, from: "pi" as const, path: undefined })),
		...features.flatMap(({ title }) => (title ? [{ name: title, from: "pi-gui" as const, path: undefined }] : [])),
		...packages.map(({ name, folder }) => ({ name, from: "person" as const, path: folder })),
	];
}
