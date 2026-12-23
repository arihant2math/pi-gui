// What every tree of the page renders inside, the app's and the fixture page's alike: Elanor's CSP provider (the
// page allows no inline `<style>`) and the Markdown and code engines, one set for the page's life.

import { MarkdownEnginesProvider } from "@earendil-works/elanor-markdown/react";
import { CSPProvider } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";
import { CodeTokenizerContext } from "../kit/code/code-colors.ts";
import { pageEngines } from "../kit/code/engines.ts";

const ENGINES = pageEngines();

/** The page's providers around `children`. */
export function Providers({ children }: { children: ReactNode }) {
	return (
		<CSPProvider disableStyleElements>
			<MarkdownEnginesProvider engines={ENGINES.markdown}>
				<CodeTokenizerContext value={ENGINES.code}>{children}</CodeTokenizerContext>
			</MarkdownEnginesProvider>
		</CSPProvider>
	);
}
