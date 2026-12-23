// What the collapsed rail shows at its top in the list's place: New and Search as icons, in the foot's column.

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { SearchIcon } from "@earendil-works/elanor-icons-react/search";
import { ButtonLink, IconButton, Stack, Tooltip } from "@earendil-works/elanor-react";
import type { ReactElement } from "react";
import { hrefOf } from "../app/router.ts";
import { openMenu } from "../commands/menu-store.ts";
import { messages } from "./messages.ts";
import rail from "./rail.module.css";
import styles from "./rail-compact.module.css";
import foot from "./rail-foot.module.css";

/** New and Search for the collapsed rail. */
export function RailCompact() {
	return (
		<Stack align="center" className={`${rail.controls} ${styles.top}`} direction="column" gap="small">
			<Tipped label={messages.new}>
				<ButtonLink
					aria-label={messages.new}
					className={foot.settings}
					density="compact"
					hierarchy="tertiary"
					href={hrefOf({ screen: "start" })}
					iconStart={<AddIcon />}
				/>
			</Tipped>
			<Tipped label={messages.search}>
				<IconButton aria-label={messages.search} density="compact" onClick={() => openMenu()}>
					<SearchIcon />
				</IconButton>
			</Tipped>
		</Stack>
	);
}

/** An icon control with its label as a tooltip beside the rail. */
function Tipped({ label, children }: { label: string; children: ReactElement }) {
	return (
		<Tooltip.Root>
			<Tooltip.Trigger render={children} />
			<Tooltip.Portal>
				<Tooltip.Positioner side="inline-end">
					<Tooltip.Popup>{label}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
}
