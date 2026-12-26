// What the server answers over HTTP: the built page, and the images sessions refer to. All of it is answered only to a
// request that names the server by its own address, to a page of its own, and sits behind the token of the launch URL.
//
// The token goes two ways from the launch URL. A cookie made from it, from which it cannot be read back, lets the
// browser load the page. Browsers send a cookie to every server on this machine, whatever its port, so a cookie opens
// no socket: for that the page offers the token itself, which the launch page left in the storage of this origin
// alone (`LAUNCH`), where no other server's page reads it.

import { createHash, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { basename, extname, join, normalize } from "node:path";
import { pipeline } from "node:stream";

/** What the HTTP side is made of. */
export interface Site {
	/** The folder of the built page. */
	webDir: string;
	/** The addresses the server is opened at: `http://127.0.0.1:<port>` and `http://localhost:<port>`. */
	origins: string[];
	token: string;
	/** The cookie's name, after the port: cookies are not kept apart by port. Its value is `cookieOf(token)`. */
	cookie: string;
	/** The data of an image a session's entry refers to. */
	blob(session: string, blob: string): Promise<{ mimeType: string; data: string }>;
}

const types: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".map": "application/json",
	".json": "application/json",
	".svg": "image/svg+xml",
	".png": "image/png",
	".ico": "image/x-icon",
	".woff": "font/woff",
	".woff2": "font/woff2",
	".ttf": "font/ttf",
	".wasm": "application/wasm",
};

/**
 * What a page of the app may load and run: its own files, and nothing written into the document. A model's words
 * that got into the page as markup can then run no script.
 */
const pagePolicy = [
	"default-src 'self'",
	// The terminal compiles WebAssembly.
	"script-src 'self' 'wasm-unsafe-eval'",
	"style-src 'self'",
	"img-src 'self' data:",
	"connect-src 'self'",
	"frame-src 'self'",
	"object-src 'none'",
	"base-uri 'none'",
	"frame-ancestors 'none'",
].join("; ");

/** A canvas's frame (web/public/canvas-frame.html) runs a model's page: never as this origin, whoever opens it. */
const framePolicy = "sandbox allow-scripts allow-forms";

/** The page's own routes: a reload of any of them answers the page. */
const pageRoute = /^\/($|new$|s\/[^/]*\/?$|settings($|\/))/;

/** esbuild names these after their content, so they never change under a name. */
const hashed = /^\/(chunks|assets)\//;

function same(a: string, b: string): boolean {
	const left = Buffer.from(a);
	const right = Buffer.from(b);
	return left.length === right.length && timingSafeEqual(left, right);
}

/** What the launch page runs: it keeps the token for the page's socket and goes on to the page, at `to` when given. */
const LAUNCH = `const asked = new URLSearchParams(location.search);
localStorage.setItem("pi-gui.token", asked.get("token"));
const to = asked.get("to") ?? "/";
location.replace(to.startsWith("/") && !to.startsWith("//") ? to : "/");
`;

/** The cookie's value for a token. */
function cookieOf(token: string): string {
	return createHash("sha256").update(token).digest("base64url");
}

/** Whether a request carries the token's cookie. */
export function hasCookie(request: IncomingMessage, site: Site): boolean {
	const cookies = request.headers.cookie?.split(";").map((cookie) => cookie.trim()) ?? [];
	return cookies.some((cookie) => same(cookie, `${site.cookie}=${cookieOf(site.token)}`));
}

/** Whether a socket's opening offers the token itself, as the protocol it would speak. */
export function offersToken(request: IncomingMessage, site: Site): boolean {
	const offered = request.headers["sec-websocket-protocol"]?.split(",") ?? [];
	return offered.some((protocol) => same(protocol.trim(), site.token));
}

/**
 * Whether a request names this server as its host. A page of another name made to resolve here (DNS rebinding) names
 * its own, and gets nothing.
 */
export function isOwnHost(request: IncomingMessage, site: Site): boolean {
	return site.origins.includes(`http://${request.headers.host}`);
}

function refuse(response: ServerResponse, status: number, words: string): void {
	response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }).end(words);
}

async function sendFile(response: ServerResponse, file: string, cache: string, headOnly: boolean): Promise<void> {
	const stats = await stat(file).catch(() => undefined);
	if (!stats?.isFile()) return refuse(response, 404, "There is nothing here.");
	response.writeHead(200, {
		"Content-Type": types[extname(file)] ?? "application/octet-stream",
		"Content-Length": stats.size,
		"Cache-Control": cache,
		...(extname(file) === ".html" && {
			"Content-Security-Policy": basename(file) === "canvas-frame.html" ? framePolicy : pagePolicy,
		}),
	});
	if (headOnly) response.end();
	// A file that goes away half read, as when the page is rebuilt, ends the answer and nothing else.
	else pipeline(createReadStream(file), response, () => {});
}

/** Answer one HTTP request. */
export async function serve(site: Site, request: IncomingMessage, response: ServerResponse): Promise<void> {
	// Cookies are not kept apart by port: a page of another local server is sent with this one's cookie. It may
	// neither frame this page nor load what is here into its own.
	response.setHeader("X-Frame-Options", "SAMEORIGIN");
	response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
	if (!isOwnHost(request, site)) return refuse(response, 421, "pi-gui answers only at its own address.");
	if (request.method !== "GET" && request.method !== "HEAD") return refuse(response, 405, "Only GET is answered.");
	const url = URL.parse(request.url ?? "/", "http://127.0.0.1");
	if (!url) return refuse(response, 400, "That address can't be read.");
	const given = url.searchParams.get("token");
	if (url.pathname === "/" && given !== null && same(given, site.token)) {
		response
			.writeHead(200, {
				"Content-Type": "text/html; charset=utf-8",
				"Set-Cookie": `${site.cookie}=${cookieOf(site.token)}; HttpOnly; SameSite=Strict; Path=/`,
				"Cache-Control": "no-store",
				"Content-Security-Policy": "default-src 'none'; script-src 'self'",
			})
			.end('<!doctype html><script src="/launch.js"></script>');
		return;
	}
	if (!hasCookie(request, site)) return refuse(response, 401, "Open pi-gui with the link it printed when it started.");
	if (url.pathname === "/launch.js") {
		response.writeHead(200, { "Content-Type": types[".js"], "Cache-Control": "no-store" }).end(LAUNCH);
		return;
	}

	let path: string;
	try {
		path = decodeURIComponent(url.pathname);
	} catch {
		return refuse(response, 400, "That address can't be read.");
	}
	const headOnly = request.method === "HEAD";
	// A subagent's blob has its path before it, slashes and all.
	const blob = /^\/blob\/([^/]+)\/(.+)$/.exec(path);
	if (blob) {
		try {
			const { mimeType, data } = await site.blob(blob[1] as string, blob[2] as string);
			const bytes = Buffer.from(data, "base64");
			response.writeHead(200, {
				"Content-Type": mimeType.startsWith("image/") ? mimeType : "application/octet-stream",
				"Content-Length": bytes.length,
				// A blob is named by its entry, and entries never change.
				"Cache-Control": "private, max-age=31536000, immutable",
				// A session file is not trusted to hold only pictures: an SVG opened by its address must not run.
				"Content-Security-Policy": "sandbox",
				"X-Content-Type-Options": "nosniff",
			});
			response.end(headOnly ? undefined : bytes);
		} catch {
			refuse(response, 404, "That image isn't in this session.");
		}
		return;
	}
	if (pageRoute.test(path)) return sendFile(response, join(site.webDir, "index.html"), "no-store", headOnly);
	// `normalize` folds every ".." of an absolute path, so the file stays under the page's folder.
	const cache = hashed.test(path) ? "public, max-age=31536000, immutable" : "no-cache";
	return sendFile(response, join(site.webDir, normalize(path)), cache, headOnly);
}
