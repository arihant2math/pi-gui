// The window's look as a canvas takes it, read from the page's tokens as the browser resolved them, and followed
// when the person's look or the device's scheme changes.

import type { Look } from "./frame-page.ts";

/** The `--pi-*` colours, each from the token it follows. */
const COLORS = {
	"--pi-background": "--semantic-color-background-canvas",
	"--pi-surface": "--semantic-color-background-surface",
	"--pi-text": "--semantic-color-text-primary",
	"--pi-text-secondary": "--semantic-color-text-secondary",
	"--pi-border": "--semantic-color-border-secondary",
	"--pi-accent": "--semantic-color-text-link",
};

const DARK = "(prefers-color-scheme: dark)";

/** The look the page has now. */
export function readLook(): Look {
	// A token may be written as a function of the scheme; a property's computed value is the colour itself.
	const probe = document.createElement("span");
	document.body.append(probe);
	const computed = getComputedStyle(probe);
	const vars: Record<string, string> = {};
	for (const [name, token] of Object.entries(COLORS)) {
		probe.style.color = `var(${token})`;
		vars[name] = computed.color;
	}
	probe.style.font = "var(--semantic-typography-code-secondary)";
	vars["--pi-font-mono"] = computed.fontFamily;
	probe.style.font = "var(--semantic-typography-ui-primary)";
	vars["--pi-font"] = computed.fontFamily;
	const text = `${computed.fontSize}/${computed.lineHeight}`;
	probe.remove();
	const chosen = document.documentElement.dataset.colorScheme;
	const scheme = chosen === "dark" || (chosen !== "light" && matchMedia(DARK).matches) ? "dark" : "light";
	return { scheme, text, vars };
}

/** Calls `changed` with the new look whenever the page's scheme, accent or code font changes; the answer stops it. */
export function followLook(changed: (look: Look) => void): () => void {
	const tell = () => changed(readLook());
	// The person's theme is an attribute of the root, and their accent and code font are in its style
	// (app/appearance.ts); without a theme the device's scheme decides.
	const observer = new MutationObserver(tell);
	observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-color-scheme", "style"] });
	const device = matchMedia(DARK);
	device.addEventListener("change", tell);
	return () => {
		observer.disconnect();
		device.removeEventListener("change", tell);
	};
}
