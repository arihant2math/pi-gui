// The locked extension set: the only extensions a session of pi-gui loads, fixed here in code.
//
// Nothing the person installed or a project brings is loaded as an extension; skills, prompts, themes and context
// files still come from pi's settings and packages. A feature adds its folder and one line to `features`.

import { existsSync } from "node:fs";
import { join } from "node:path";
import {
	createCodemodeExtension,
	createMcpExtension,
	createToolSearchExtension,
	type DefaultResourceLoader,
	type InlineExtension,
} from "@earendil-works/pi-coding-agent";
import type { Feature } from "../feature.ts";

/** pi's own codemode, in the slot of the kernel-backed one until that lands. */
const codemode: Feature = { name: "codemode", extension: () => createCodemodeExtension() };

/** The built-in features, in the order their extensions load. */
export const features: Feature[] = [codemode];

/** Packages of the person's pi install that load unchanged, when they are installed. */
const ALLOWED_PACKAGES = ["pi-web-access", "pi-ghostty"];

type LoaderOptions = ConstructorParameters<typeof DefaultResourceLoader>[0];

/** Loader options under which `extensions`, pi's built-in extensions and the allowed packages load, and no others. */
export function lockedExtensions(
	agentDir: string,
	extensions: InlineExtension[],
): Pick<LoaderOptions, "noExtensions" | "additionalExtensionPaths" | "extensionFactories" | "packageCommandOutput"> {
	return {
		noExtensions: true,
		additionalExtensionPaths: ALLOWED_PACKAGES.map((name) => join(agentDir, "npm", "node_modules", name)).filter(
			(path) => existsSync(path),
		),
		extensionFactories: [...extensions, createToolSearchExtension(), createMcpExtension()],
		packageCommandOutput: "capture",
	};
}
