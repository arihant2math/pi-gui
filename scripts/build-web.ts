// Builds the page: src/web -> dist/web. CSS modules are files named `*.module.css`; fonts, pictures and WebAssembly
// are copied beside the bundle under hashed names. The fixture pages (`/fixtures.html`), which draw the views over
// recorded states for whoever works on them, are built only when asked for: `--fixtures`.

import { cp, mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type BuildOptions, build, context } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Where the built page is served from. `PI_GUI_WEB_DIR` moves it, so several builds can run side by side. */
export const webDir = process.env.PI_GUI_WEB_DIR ?? join(root, "dist", "web");

const options = (fixtures: boolean): BuildOptions => ({
	absWorkingDir: root,
	entryPoints: { main: "src/web/main.tsx", ...(fixtures && { fixtures: "src/web/fixtures/main.tsx" }) },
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
	// Files are named from the server's root. A script that fetches one would otherwise ask for it beside the page's
	// address, which in a session is `/s/<id>`.
	publicPath: "/",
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
});

async function copyStatic(fixtures: boolean): Promise<void> {
	await mkdir(webDir, { recursive: true });
	await cp(join(root, "src/web/index.html"), join(webDir, "index.html"));
	if (fixtures) await cp(join(root, "src/web/fixtures/index.html"), join(webDir, "fixtures.html"));
	await cp(join(root, "src/web/public"), webDir, { recursive: true });
}

/** Build the page once, with the fixture pages when `fixtures` asks for them. */
export async function buildWeb(fixtures = false): Promise<void> {
	await rm(webDir, { recursive: true, force: true });
	await build(options(fixtures));
	await copyStatic(fixtures);
}

/** Build the page and rebuild it whenever a source file changes. */
export async function watchWeb(fixtures = false): Promise<void> {
	await rm(webDir, { recursive: true, force: true });
	await copyStatic(fixtures);
	const watcher = await context(options(fixtures));
	await watcher.watch();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const fixtures = process.argv.includes("--fixtures");
	if (process.argv.includes("--watch")) await watchWeb(fixtures);
	else await buildWeb(fixtures);
}
