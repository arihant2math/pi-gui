// Fork…: a page of the command menu listing the messages the person sent, on every branch, as pi's `/fork` does. The
// last one comes first and is the one Enter takes. A pick starts a new session that ends just before the message,
// with the message in its composer.

import { CallSplitIcon } from "@earendil-works/elanor-icons-react/call-split";
import { useMemo } from "react";
import { MenuMessage, MenuResult } from "../../commands/menu-parts.tsx";
import type { MenuPage, MenuPageProps } from "../../commands/menu-store.ts";
import { TimeAgo } from "../../kit/time-ago.ts";
import { errorText, notify } from "../../notices/notices.ts";
import { cantFork, forkBefore } from "../acts.ts";
import type { TreeHold } from "../hold.ts";
import { messages } from "../messages.ts";
import { isForkPoint } from "../model/moves.ts";
import { pathTo, treeOf } from "../model/nodes.ts";
import { entryWords } from "../model/words.ts";

function ForkPage({ hold, query, close }: MenuPageProps & { hold: TreeHold }) {
	const { entries, leafId } = hold.state();
	const points = useMemo(() => {
		const tree = treeOf(entries);
		const path = pathTo(tree, leafId);
		return entries
			.filter(isForkPoint)
			.map((entry) => ({
				id: entry.id,
				text: entryWords(entry, tree).text,
				at: Date.parse(entry.timestamp),
				elsewhere: !path.has(entry.id),
			}))
			.toReversed();
	}, [entries, leafId]);
	const refusal = cantFork(hold);
	if (refusal !== undefined) return <MenuMessage>{refusal}</MenuMessage>;
	if (points.length === 0) return <MenuMessage>{messages.noForkPoints}</MenuMessage>;
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	const found = points.filter((point) => words.every((word) => point.text.toLowerCase().includes(word)));
	if (found.length === 0) return <MenuMessage>{messages.nothingFound}</MenuMessage>;
	const pick = (id: string) => {
		close();
		forkBefore(hold, id).then(
			(forked) => (forked ? undefined : notify("info", messages.forkRefused)),
			(error: unknown) => notify("error", messages.couldnt(messages.forkFromHere, errorText(error))),
		);
	};
	return found.map((point) => (
		<MenuResult
			hint={point.elsewhere ? messages.onAnotherBranch : undefined}
			icon={CallSplitIcon}
			key={point.id}
			onPick={() => pick(point.id)}
			title={point.text}
			value={point.id}
		>
			<TimeAgo at={point.at} />
		</MenuResult>
	));
}

/** The fork picker of the session `hold` reaches, as a page of the command menu. */
export function forkPage(hold: TreeHold): MenuPage {
	return {
		title: messages.forkChip,
		placeholder: messages.forkPlaceholder,
		component: (props) => <ForkPage {...props} hold={hold} />,
	};
}
