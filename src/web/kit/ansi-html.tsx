// The host's terminal text as HTML (host/ansi.ts): escaped text in spans whose styles it built from numbers. The
// page's policy applies no style written in markup, so each span's goes aside as the markup is read and onto the
// span through the CSSOM once it is in the page.

import { type ComponentProps, useLayoutEffect, useRef } from "react";

/** A `span` or `p` showing the host's `html` in the colours its terminal text had. */
export function AnsiHtml({
	as: Tag = "span",
	html,
	...props
}: { as?: "span" | "p"; html: string } & ComponentProps<"span">) {
	const own = useRef<HTMLSpanElement & HTMLParagraphElement>(null);
	// Escaped text holds no "<": only the host's own spans match.
	const markup = html.replaceAll('<span style="', '<span data-ansi="');
	// biome-ignore lint/correctness/useExhaustiveDependencies: new markup has new spans
	useLayoutEffect(() => {
		for (const span of own.current?.querySelectorAll<HTMLElement>("[data-ansi]") ?? []) {
			span.style.cssText = span.dataset.ansi ?? "";
		}
	}, [markup]);
	// biome-ignore lint/security/noDangerouslySetInnerHtml: see the head.
	return <Tag {...props} dangerouslySetInnerHTML={{ __html: markup }} ref={own} />;
}
