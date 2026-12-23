// A tree row's menu: go there, fork before a message of the person's, its label, its text. One menu for the whole
// tree, opened at the row's ⋯, where the pointer asked for it, or at the keyboard's row.

import { BookmarkIcon } from "@earendil-works/elanor-icons-react/bookmark";
import { CallSplitIcon } from "@earendil-works/elanor-icons-react/call-split";
import { ContentCopyIcon } from "@earendil-works/elanor-icons-react/content-copy";
import { EditIcon } from "@earendil-works/elanor-icons-react/edit";
import { KeyboardReturnIcon } from "@earendil-works/elanor-icons-react/keyboard-return";
import { LabelOffIcon } from "@earendil-works/elanor-icons-react/label-off";
import { useState } from "react";
import { Menu } from "../kit/overlays.ts";
import { messages } from "./messages.ts";
import { isForkPoint, landingOf } from "./model/moves.ts";
import type { TreeNode } from "./model/nodes.ts";

/** Where the menu stands: the row it is of, and the element or the point it opens at. */
export interface RowMenuAt {
	readonly id: string;
	readonly anchor: Element | { getBoundingClientRect(): DOMRect };
}

/** The menu of the row `at` names, open while it names one. `here`: the conversation stands on the row already. */
export function RowMenu(props: {
	readonly at: RowMenuAt | undefined;
	readonly entry: TreeNode | undefined;
	readonly here: boolean;
	readonly onClose: () => void;
	readonly onSelect: (id: string) => void;
	readonly onFork: (id: string) => void;
	readonly onLabel: (id: string) => void;
	readonly onRemoveLabel: (id: string) => void;
	readonly onCopy: (id: string) => void;
}) {
	// The row's items stay while the menu closes.
	const [last, setLast] = useState({ at: props.at, entry: props.entry, here: props.here });
	if (props.at !== undefined && props.at !== last.at) setLast({ at: props.at, entry: props.entry, here: props.here });
	const { at, entry, here } = props.at === undefined ? last : props;
	const id = at?.id ?? "";
	const resends = entry !== undefined && landingOf(entry.entry) !== entry.entry.id;
	return (
		<Menu.Root onOpenChange={(open) => (open ? undefined : props.onClose())} open={props.at !== undefined}>
			<Menu.Portal>
				<Menu.Positioner align="start" anchor={at?.anchor} sideOffset={4}>
					<Menu.Popup data-tree-menu="">
						{entry === undefined ? null : (
							<>
								<Menu.Item
									data-tree-act="go"
									disabled={here}
									icon={resends ? <EditIcon /> : <KeyboardReturnIcon />}
									onClick={() => props.onSelect(id)}
								>
									{resends ? messages.editAndResend : messages.goHere}
								</Menu.Item>
								{isForkPoint(entry.entry) ? (
									<Menu.Item data-tree-act="fork" icon={<CallSplitIcon />} onClick={() => props.onFork(id)}>
										{messages.forkFromHere}
									</Menu.Item>
								) : null}
								<Menu.Separator />
								<Menu.Item data-tree-act="label" icon={<BookmarkIcon />} onClick={() => props.onLabel(id)}>
									{entry.label === undefined ? messages.addLabel : messages.editLabel}
								</Menu.Item>
								{entry.label === undefined ? null : (
									<Menu.Item
										data-tree-act="unlabel"
										icon={<LabelOffIcon />}
										onClick={() => props.onRemoveLabel(id)}
									>
										{messages.removeLabel}
									</Menu.Item>
								)}
								<Menu.Item data-tree-act="copy" icon={<ContentCopyIcon />} onClick={() => props.onCopy(id)}>
									{messages.copyText}
								</Menu.Item>
							</>
						)}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
