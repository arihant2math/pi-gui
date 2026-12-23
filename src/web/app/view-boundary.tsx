// From Pi Roam (apps/roam/plugins/chrome/view-boundary.tsx): the failure goes to the console, the words are this
// page's own, and Details is drawn as Elanor's button.
//
// The boundary around the page's view or a part of one: a view that throws while it renders shows that in its place
// (or inside its `frame`: a modal's failure stays dismissible); the frame around it stays. Another address renders
// it again.

import { Button, CodeSnippet, Collapsible, EmptyState } from "@earendil-works/elanor-react";
import { Component, type ComponentType, type ReactNode } from "react";
import { messages } from "./messages.ts";

/** What the boundary shows and what it keeps: the code it renders with, and the error that threw (if any). */
type BoundaryProps = {
	/** What the view is drawn for (the route's parts); any of them new starts afresh. */
	readonly code: readonly unknown[];
	/** What the failure shows inside (none: in the view's place). */
	readonly frame?: ComponentType<{ readonly children: ReactNode }>;
	readonly children: ReactNode;
};

type BoundaryState = { readonly code: readonly unknown[]; readonly failed: { readonly error: unknown } | undefined };

/** Renders `children`, or the error they threw while rendering, until `code` changes. */
export class ViewBoundary extends Component<BoundaryProps, BoundaryState> {
	constructor(props: BoundaryProps) {
		super(props);
		this.state = { code: props.code, failed: undefined };
	}

	/** New code, or another address, starts without the old error. */
	static getDerivedStateFromProps(props: BoundaryProps, state: BoundaryState): Partial<BoundaryState> | null {
		const same =
			props.code.length === state.code.length && props.code.every((value, index) => value === state.code[index]);
		return same ? null : { code: props.code, failed: undefined };
	}

	/** The view's error, kept until something else is shown. */
	static getDerivedStateFromError(error: unknown): Partial<BoundaryState> {
		return { failed: { error } };
	}

	/** Reported once per failure. */
	componentDidCatch(error: unknown): void {
		console.error("a view failed", error);
	}

	render(): ReactNode {
		const { failed } = this.state;
		if (failed === undefined) return this.props.children;
		const text = failed.error instanceof Error ? failed.error.message : String(failed.error);
		const Frame = this.props.frame;
		const shown = (
			<EmptyState.Root data-view-error="" role="alert">
				<EmptyState.Body>
					<EmptyState.Copy>
						<EmptyState.Title level={2}>{messages.viewFailed}</EmptyState.Title>
					</EmptyState.Copy>
					<Collapsible.Root>
						<Collapsible.Trigger render={<Button density="compact" hierarchy="tertiary" />}>
							{messages.details}
						</Collapsible.Trigger>
						<Collapsible.Panel>
							<CodeSnippet>{text}</CodeSnippet>
						</Collapsible.Panel>
					</Collapsible.Root>
				</EmptyState.Body>
			</EmptyState.Root>
		);
		return Frame === undefined ? shown : <Frame>{shown}</Frame>;
	}
}
