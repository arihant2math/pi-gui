// The popups the page draws (after Pi Roam's overlay wrappers, apps/roam/src/api/v1/web/overlay-wrappers.ts and
// popup.ts): `Menu`, `ContextMenu` and `Popover` are Elanor's namespaces with two of the page's rules added. A root
// closes when the page moves Back or Forward, so no popup follows onto the screen the page lands on; a popup is a
// modal command scope, so a key pressed inside it never runs a command of the view under it. `Modal` and `Drawer`
// have the second rule alone: what opens one decides when it closes. A menu has a third: the repeats of a held key
// press no item, so the Enter that opened it doesn't also take the item the focus lands on. Use these everywhere,
// never Elanor's directly.

import {
	type ContextMenuRootProps,
	type DrawerPopupProps,
	ContextMenu as ElanorContextMenu,
	Drawer as ElanorDrawer,
	Menu as ElanorMenu,
	Modal as ElanorModal,
	Popover as ElanorPopover,
	type MenuPopupProps,
	type MenuRootProps,
	type ModalPopupProps,
	type PopoverPopupProps,
	type PopoverRootProps,
} from "@earendil-works/elanor-react";
import { type ComponentType, createElement, type Ref, type RefObject, useCallback, useEffect, useRef } from "react";
import { ScopeContext, useScope } from "../commands/scope.ts";

/** Elanor's `Menu`, closing on Back and Forward, its popup a modal command scope whose items take a new press. */
export const Menu: Omit<typeof ElanorMenu, "Root" | "Popup"> & {
	Root: ComponentType<MenuRootProps>;
	Popup: ComponentType<MenuPopupProps>;
} = { ...ElanorMenu, Root: rootOf(ElanorMenu.Root), Popup: menuPopupOf(ElanorMenu.Popup) };

/** Elanor's `ContextMenu`, with the same rules as `Menu`. */
export const ContextMenu: Omit<typeof ElanorContextMenu, "Root" | "Popup"> & {
	Root: ComponentType<ContextMenuRootProps>;
	Popup: ComponentType<MenuPopupProps>;
} = { ...ElanorContextMenu, Root: rootOf(ElanorContextMenu.Root), Popup: menuPopupOf(ElanorContextMenu.Popup) };

/**
 * Elanor's `Popover`, closing on Back and Forward, its popup a modal command scope. The Enter pressed in it does nothing
 * outside it while it is held, wherever the popover's close puts the focus.
 */
export const Popover: Omit<typeof ElanorPopover, "Root" | "Popup"> & {
	Root: ComponentType<PopoverRootProps>;
	Popup: ComponentType<PopoverPopupProps>;
} = { ...ElanorPopover, Root: rootOf(ElanorPopover.Root), Popup: popoverPopupOf(ElanorPopover.Popup) };

/** Elanor's `Modal`, its popup a modal command scope. */
export const Modal: Omit<typeof ElanorModal, "Popup"> & { Popup: ComponentType<ModalPopupProps> } = {
	...ElanorModal,
	Popup: popupOf(ElanorModal.Popup),
};

/** Elanor's `Drawer`, its popup a modal command scope. */
export const Drawer: Omit<typeof ElanorDrawer, "Popup"> & { Popup: ComponentType<DrawerPopupProps> } = {
	...ElanorDrawer,
	Popup: popupOf(ElanorDrawer.Popup),
};

type Actions = { close: () => void; unmount: () => void };

/** A root that closes its popup when the page traverses. */
function rootOf<P extends { actionsRef?: RefObject<Actions | null> | undefined }>(
	Root: ComponentType<P>,
): ComponentType<P> {
	return function PopupRoot(props: P) {
		const own = useRef<Actions | null>(null);
		const actions = props.actionsRef ?? own;
		useEffect(() => {
			const popped = () => actions.current?.close();
			window.addEventListener("popstate", popped);
			return () => window.removeEventListener("popstate", popped);
		}, [actions]);
		return createElement(Root, { ...props, actionsRef: actions });
	};
}

/** A popover's popup: a modal command scope, the Enter pressed in it kept to it. */
function popoverPopupOf(Popup: ComponentType<PopoverPopupProps>): ComponentType<PopoverPopupProps> {
	const Scoped = popupOf(Popup);
	return function PopoverPopup(props: PopoverPopupProps) {
		const onKeyDownCapture: PopoverPopupProps["onKeyDownCapture"] = (event) => {
			if (event.key === "Enter" && !event.repeat) keepRepeats(event.currentTarget);
			props.onKeyDownCapture?.(event);
		};
		return createElement(Scoped, { ...props, onKeyDownCapture });
	};
}

/**
 * Drops the repeats of the Enter down now that land outside `popup`, until a key is pressed anew. The button it presses
 * may close the popover, which gives the focus back to its trigger: the repeats would open it again. Inside they stay,
 * for a text area's lines. Space needs none of this: it presses a button as it is let go.
 */
function keepRepeats(popup: HTMLElement): void {
	const onKeyDown = (event: KeyboardEvent) => {
		if (!event.repeat) return removeEventListener("keydown", onKeyDown, true);
		if (event.key !== "Enter" || popup.contains(event.target as Node)) return;
		event.preventDefault();
		event.stopPropagation();
	};
	addEventListener("keydown", onKeyDown, true);
}

/** A popup drawn as a modal command scope. */
function popupOf<P extends { ref?: Ref<HTMLDivElement> | undefined }>(Popup: ComponentType<P>): ComponentType<P> {
	return function ScopedPopup(props: P) {
		const { scope, ref: mark } = useScope({ modal: true });
		const { ref: theirs } = props;
		const ref = useCallback(
			(element: HTMLDivElement | null) => {
				const unmark = mark(element);
				if (typeof theirs === "function") theirs(element);
				else if (theirs) theirs.current = element;
				return () => {
					unmark();
					if (typeof theirs === "function") theirs(null);
					else if (theirs) theirs.current = null;
				};
			},
			[mark, theirs],
		);
		return createElement(ScopeContext, { value: scope }, createElement(Popup, { ...props, ref }));
	};
}

/** A menu's popup: a modal command scope in which a held key's repeats press no item. */
function menuPopupOf(Popup: ComponentType<MenuPopupProps>): ComponentType<MenuPopupProps> {
	const Scoped = popupOf(Popup);
	return function PressedPopup(props: MenuPopupProps) {
		// Caught before the item has it; Base UI presses no item for a key whose default is prevented.
		const onKeyDownCapture: MenuPopupProps["onKeyDownCapture"] = (event) => {
			if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
			props.onKeyDownCapture?.(event);
		};
		return createElement(Scoped, { ...props, onKeyDownCapture });
	};
}
