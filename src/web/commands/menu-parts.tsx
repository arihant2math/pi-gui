// From Pi Roam (apps/roam/plugins/commands/menu-parts.tsx): a pick is a plain function the row runs, and a row that
// goes somewhere is a link the page's root follows.
//
// The command menu's parts, for the root page and for every page inside the menu: a titled group of rows
// (`MenuGroup`), one row (`MenuResult`), and words in the rows' place (`MenuMessage`). The menu draws a page inside
// its one list (Elanor's `SearchDialog.List`, which numbers its results for the arrows and Enter), so a group is a
// titled part of that list, never a list of its own. A row is Elanor's result, a link by default: a row with an
// address is one; a row that acts renders a button, and a press or Enter on it runs its pick.

import { SearchDialog } from "@earendil-works/elanor-react";
import { type ComponentType, type MouseEvent, type ReactNode, useId } from "react";
import styles from "./menu-parts.module.css";
import { closeMenu } from "./menu-store.ts";

/** Rows under a heading. */
export function MenuGroup({ title, children }: { title: string; children: ReactNode }) {
	const id = useId();
	return (
		// A listbox's group of options is a role no element has (a fieldset groups a form's controls).
		// biome-ignore lint/a11y/useSemanticElements: see above
		<div aria-labelledby={id} className={styles.group} data-menu-group="" role="group">
			<div className={styles.heading} id={id}>
				{title}
			</div>
			{children}
		</div>
	);
}

/** Words in the rows' place: "Nothing found", "Searching…", a failure. */
export function MenuMessage({ children }: { children: ReactNode }) {
	return <SearchDialog.Message className={styles.message}>{children}</SearchDialog.Message>;
}

/**
 * One row of the menu: its icon, title, hint, and what stands at its end (a command's keys, a session's time). With
 * `href` it is a link to a place in the app; with `onPick` a press or Enter runs it. `onContinue`, where given, is
 * what Tab on the highlighted row does (a folder picker goes into the folder). `wholeTitle` wraps a title too long for
 * the row, where it would be cut, and puts the row's end under it where the two don't fit side by side.
 */
export function MenuResult(props: {
	/** Its identity among the rows: a command's id, a session's id, a path. */
	value: string;
	title: string;
	hint?: string;
	icon?: ComponentType;
	href?: string;
	onPick?: () => void;
	onContinue?: () => void;
	wholeTitle?: boolean;
	children?: ReactNode;
}) {
	const Icon = props.icon;
	const { onPick, href } = props;
	const onClick = (event: MouseEvent) => {
		if (href !== undefined) {
			// The page's root follows the link. Elanor's result closes only its own dialog, not a phone's drawer, so the
			// menu is closed here; a click with a modifier opens the link elsewhere and leaves it open.
			if (!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) closeMenu();
			return;
		}
		// Elanor's result closes the dialog on its click: a pick closes the menu itself, or turns it to a page.
		event.preventDefault();
		onPick?.();
	};
	return (
		<SearchDialog.Result
			className={styles.row}
			data-menu-continue={props.onContinue === undefined ? undefined : ""}
			data-menu-row={props.value}
			data-whole-title={props.wholeTitle ? "" : undefined}
			href={href ?? ""}
			nativeButton={href === undefined}
			onClick={onClick}
			ref={props.onContinue === undefined ? undefined : continues(props.onContinue)}
			render={href === undefined ? renderButton : undefined}
			value={props.value}
		>
			<span aria-hidden="true" className={styles.icon}>
				{Icon === undefined ? null : <Icon />}
			</span>
			<span className={styles.title}>{props.title}</span>
			{props.hint === undefined ? null : <span className={styles.hint}>{props.hint}</span>}
			<span className={styles.end}>{props.children}</span>
		</SearchDialog.Result>
	);
}

/** What Tab does on each row that goes on, by its element: the field finds the highlighted row's. */
const continuing = new WeakMap<Element, () => void>();

/** A ref keeping a row's continue while it is drawn. */
function continues(onContinue: () => void) {
	return (element: HTMLElement | null) => {
		if (element !== null) continuing.set(element, onContinue);
	};
}

/** Runs the continue of the row `element`, if it has one; answers whether it had. */
export function continueRow(element: Element | null): boolean {
	const goOn = element === null ? undefined : continuing.get(element);
	goOn?.();
	return goOn !== undefined;
}

/** A result as a button: its `href` (Elanor's result asks for one) unused. */
function renderButton({ href: _href, children, ...props }: { href?: string; children?: ReactNode }) {
	return (
		<button type="button" {...props}>
			{children}
		</button>
	);
}
