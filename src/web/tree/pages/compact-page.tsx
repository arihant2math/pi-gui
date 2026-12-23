// Compact context…: a page of the command menu whose field takes instructions for the summary, or none. Enter
// compacts, as pi's `/compact [instructions]`; how it goes shows in the transcript.

import { CompressIcon } from "@earendil-works/elanor-icons-react/compress";
import { MenuResult } from "../../commands/menu-parts.tsx";
import type { MenuPage, MenuPageProps } from "../../commands/menu-store.ts";
import { errorText, notify } from "../../notices/notices.ts";
import { compact } from "../acts.ts";
import type { TreeHold } from "../hold.ts";
import { messages } from "../messages.ts";

function CompactPage({ hold, query, close }: MenuPageProps & { hold: TreeHold }) {
	const instructions = query.trim();
	const pick = () => {
		close();
		compact(hold, instructions).catch((error: unknown) =>
			notify("error", messages.couldnt(messages.compactNow, errorText(error))),
		);
	};
	return (
		<MenuResult
			hint={instructions === "" ? undefined : messages.compactWith(instructions)}
			icon={CompressIcon}
			onPick={pick}
			title={messages.compactNow}
			value="compact"
		/>
	);
}

/** The page that compacts the context of the session `hold` reaches. */
export function compactPage(hold: TreeHold): MenuPage {
	return {
		title: messages.compactChip,
		placeholder: messages.compactPlaceholder,
		component: (props) => <CompactPage {...props} hold={hold} />,
	};
}
