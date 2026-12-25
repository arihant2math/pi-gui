// Where a command's handler applies (after Pi Roam's command scopes, apps/roam/src/api/v1/web/command-scope.ts, much
// reduced): a scope is a part of the page with handlers of its own, a pane or a popup. A key press and the command
// menu look for a handler from the scope the focus is in outward to the page; a modal scope (a menu, a popover, a
// sheet) stops the walk, so a key pressed inside it never reaches the view under it.

import {
	createContext,
	createElement,
	type HTMLAttributes,
	type ReactNode,
	type Ref,
	use,
	useCallback,
	useLayoutEffect,
	useMemo,
} from "react";

/** A part of the page with command handlers of its own. */
export interface Scope {
	readonly parent: Scope | undefined;
	readonly modal: boolean;
}

/** The scope a component renders in; `undefined` is the page itself. */
export const ScopeContext = createContext<Scope | undefined>(undefined);

const byElement = new WeakMap<Element, Scope>();
/**
 * The modal scopes in the page, the top one last, each with its element: one on its way out is marked `data-closed`
 * (Base UI), and one kept mounted while closed is `hidden` as well.
 */
const modals: { scope: Scope; element: Element }[] = [];
const modalListeners = new Set<() => void>();
let preferred: Scope | undefined;

/**
 * A scope under the one this component renders in, and the ref that marks its element. A modal scope lies over those
 * open before it; `"lowest"`, under every one: drawn in the page itself, where popups cover it.
 */
export function useScope(options?: { modal?: boolean | "lowest"; preferred?: boolean }): {
	scope: Scope;
	ref: (element: Element | null) => () => void;
} {
	const parent = use(ScopeContext);
	const lowest = options?.modal === "lowest";
	const modal = lowest || options?.modal === true;
	const scope = useMemo<Scope>(() => ({ parent, modal }), [parent, modal]);
	const ref = useCallback(
		(element: Element | null) => {
			if (element === null) return () => {};
			byElement.set(element, scope);
			const mine = { scope, element };
			if (!modal) return () => byElement.delete(element);
			if (lowest) modals.unshift(mine);
			else modals.push(mine);
			// One kept mounted opens and closes by its `hidden`.
			const hidden = new MutationObserver(modalsChanged);
			hidden.observe(element, { attributeFilter: ["hidden"] });
			modalsChanged();
			return () => {
				byElement.delete(element);
				hidden.disconnect();
				modals.splice(modals.indexOf(mine), 1);
				modalsChanged();
			};
		},
		[scope, modal, lowest],
	);
	// The scope keys go to while the focus is in none: the pane in use.
	const wanted = options?.preferred === true;
	useLayoutEffect(() => {
		if (!wanted) return;
		preferred = scope;
		return () => {
			if (preferred === scope) preferred = undefined;
		};
	}, [wanted, scope]);
	return { scope, ref };
}

/** A `div` that is a command scope: handlers inside it run only while the focus is in it, or it is `preferred`. */
export function CommandScope({
	preferred: wanted,
	children,
	ref: theirs,
	...props
}: HTMLAttributes<HTMLDivElement> & { preferred?: boolean; children?: ReactNode; ref?: Ref<HTMLDivElement> }) {
	const { scope, ref } = useScope({ preferred: wanted });
	const both = useCallback(
		(element: HTMLDivElement | null) => {
			const unmark = ref(element);
			if (typeof theirs === "function") theirs(element);
			else if (theirs) theirs.current = element;
			return () => {
				unmark();
				if (typeof theirs === "function") theirs(null);
				else if (theirs) theirs.current = null;
			};
		},
		[ref, theirs],
	);
	return createElement(ScopeContext, { value: scope }, createElement("div", { ...props, ref: both }, children));
}

/** The scopes a handler is looked for in, innermost first, for a focus on `focused`; the last, `undefined`, is the page. */
export function scopeChain(focused: Element | null): (Scope | undefined)[] {
	let start: Scope | undefined;
	for (let at = focused; at !== null && start === undefined; at = at.parentElement) start = byElement.get(at);
	const top = modals.findLast(({ element }) => !element.matches("[hidden], [data-closed]"))?.scope;
	if (top !== undefined && !within(start, top)) start = top;
	start ??= preferred;
	const chain: (Scope | undefined)[] = [];
	for (let scope = start; scope !== undefined; scope = scope.parent) {
		chain.push(scope);
		if (scope.modal) break;
	}
	chain.push(undefined);
	return chain;
}

/** Whether `focused` is in a popup: a modal scope, or a scope inside one. */
export function inPopup(focused: Element): boolean {
	let scope: Scope | undefined;
	for (let at: Element | null = focused; at !== null && scope === undefined; at = at.parentElement)
		scope = byElement.get(at);
	for (; scope !== undefined; scope = scope.parent) if (scope.modal) return true;
	return false;
}

/** Whether a popup shows that `element` is not in. One on its way out does: it holds the focus until it is gone. */
export function underPopup(element: Element): boolean {
	return modals.some((modal) => !modal.element.matches("[hidden]") && !modal.element.contains(element));
}

/** Calls `changed` whenever a popup opens or is gone, until the function it returns is called. */
export function onPopupsChange(changed: () => void): () => void {
	modalListeners.add(changed);
	return () => modalListeners.delete(changed);
}

function modalsChanged(): void {
	for (const changed of modalListeners) changed();
}

function within(scope: Scope | undefined, ancestor: Scope): boolean {
	for (let at = scope; at !== undefined; at = at.parent) if (at === ancestor) return true;
	return false;
}
