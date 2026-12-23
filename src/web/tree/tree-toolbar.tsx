// The Tree pane's bar: the search, and pi's filters with the switch for when labels were set.

import { CheckIcon } from "@earendil-works/elanor-icons-react/check";
import { FilterListIcon } from "@earendil-works/elanor-icons-react/filter-list";
import { Button, Search } from "@earendil-works/elanor-react";
import type { KeyboardEvent, RefObject } from "react";
import { Menu } from "../kit/overlays.ts";
import { messages } from "./messages.ts";
import { TREE_FILTERS, type TreeFilter } from "./model/rows.ts";
import styles from "./tree.module.css";

/** The bar over the tree's rows. `onTyping` is told while the search holds the focus. */
export function TreeToolbar(props: {
	readonly query: string;
	readonly onQuery: (query: string) => void;
	readonly search: RefObject<HTMLInputElement | null>;
	readonly onSearchKey: (event: KeyboardEvent<HTMLInputElement>) => void;
	readonly onTyping: (typing: boolean) => void;
	readonly filter: TreeFilter;
	readonly onFilter: (filter: TreeFilter) => void;
	readonly labelTimes: boolean;
	readonly onLabelTimes: (shown: boolean) => void;
}) {
	const { filter, labelTimes } = props;
	return (
		<div className={styles.toolbar} data-tree-toolbar="">
			<Search
				aria-label={messages.search}
				data-tree-search=""
				density="compact"
				onBlur={() => props.onTyping(false)}
				onFocus={() => props.onTyping(true)}
				onKeyDown={props.onSearchKey}
				onValueChange={props.onQuery}
				placeholder={messages.search}
				ref={props.search}
				rootClassName={styles.search}
				value={props.query}
			/>
			<Menu.Root>
				<Menu.Trigger
					render={
						<Button
							aria-label={`${messages.filter}: ${messages.filterName[filter]}`}
							data-tree-filter={filter}
							density="compact"
							hierarchy="tertiary"
							iconStart={<FilterListIcon />}
						/>
					}
				>
					{messages.filterName[filter]}
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="end" sideOffset={4}>
						<Menu.Popup data-tree-filter-menu="">
							{TREE_FILTERS.map((each) => (
								<Menu.Item
									data-tree-filter-item={each}
									endAdornment={each === filter ? <CheckIcon /> : undefined}
									key={each}
									onClick={() => props.onFilter(each)}
								>
									{messages.filterName[each]}
								</Menu.Item>
							))}
							<Menu.Separator />
							<Menu.Item data-tree-label-times="" onClick={() => props.onLabelTimes(!labelTimes)}>
								{labelTimes ? messages.hideLabelTimes : messages.showLabelTimes}
							</Menu.Item>
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
		</div>
	);
}
