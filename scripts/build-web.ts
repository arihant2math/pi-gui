// Builds the page: src/web -> dist/web. CSS modules are files named `*.module.css`; fonts, pictures and WebAssembly
// are copied beside the bundle under hashed names.

import { cp, mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type BuildOptions, build, context } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Where the built page is served from. `PI_GUI_WEB_DIR` moves it, so several builds can run side by side. */
export const webDir = process.env.PI_GUI_WEB_DIR ?? join(root, "dist", "web");

const options: BuildOptions = {
	absWorkingDir: root,
	entryPoints: { main: "src/web/main.tsx", fixtures: "src/web/fixtures/main.tsx" },
	outdir: webDir,
	bundle: true,
	splitting: true,
	format: "esm",
	target: "es2024",
	jsx: "automatic",
	sourcemap: true,
	entryNames: "[name]",
	chunkNames: "chunks/[name]-[hash]",
	assetNames: "assets/[name]-[hash]",
	loader: {
		".module.css": "local-css",
		".woff2": "file",
		".png": "file",
		".svg": "file",
		".wasm": "file",
		".ttf": "file",
		".woff": "file",
	},
	define: { "process.env.NODE_ENV": '"production"' },
	logLevel: "warning",
};

async function copyStatic(): Promise<void> {
	await mkdir(webDir, { recursive: true });
	await cp(join(root, "src/web/index.html"), join(webDir, "index.html"));
	await cp(join(root, "src/web/fixtures/index.html"), join(webDir, "fixtures.html"));
	await cp(join(root, "src/web/public"), webDir, { recursive: true });
}

/** Build the page once. */
export async function buildWeb(): Promise<void> {
	await rm(webDir, { recursive: true, force: true });
	await build(options);
	await copyStatic();
}

/** Build the page and rebuild it whenever a source file changes. */
export async function watchWeb(): Promise<void> {
	await rm(webDir, { recursive: true, force: true });
	await copyStatic();
	const watcher = await context(options);
	await watcher.watch();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	if (process.argv.includes("--watch")) await watchWeb();
	else await buildWeb();
}
