// "Trust this folder…": pi's `/trust` as a page of the command menu. It saves a decision for the folder, or for
// every folder beside it, that holds for sessions opened from then on; the session it was asked in goes on as it is.

import { MenuResult } from "../commands/menu-parts.tsx";
import type { MenuPage, MenuPageProps } from "../commands/menu-store.ts";
import { rankLabel } from "../commands/rank.ts";
import { errorText, notify } from "../notices/notices.ts";
import { shortPath, useInfo } from "../stores/info.ts";
import { useServer } from "../transport/server.ts";
import { messages } from "./messages.ts";
import { parentOf } from "./paths.ts";

/** The trust page for the folder `cwd`. */
export function trustPage(cwd: string): MenuPage {
	return {
		title: messages.chip,
		placeholder: messages.placeholder,
		component: (props) => <TrustPage {...props} cwd={cwd} />,
	};
}

function TrustPage({ query, close, cwd }: MenuPageProps & { cwd: string }) {
	const server = useServer();
	const home = useInfo()?.home;
	const parent = parentOf(cwd);
	const save = (trusted: boolean, forParent: boolean) => {
		close();
		server.call("global.setTrust", { cwd, trusted, remember: true, parent: forParent }).then(
			() => notify("info", messages.saved),
			(error) => notify("error", errorText(error)),
		);
	};
	const choices = [
		{ id: "trust", title: messages.trust, hint: messages.trustHint, run: () => save(true, false) },
		...(parent === undefined
			? []
			: [
					{
						id: "parent",
						title: messages.trustParent(shortPath(parent, home)),
						hint: messages.parentHint,
						run: () => save(true, true),
					},
				]),
		{ id: "distrust", title: messages.distrust, hint: messages.distrustHint, run: () => save(false, false) },
	];
	return choices
		.filter(({ title }) => rankLabel(query, title) > 0)
		.map(({ id, title, hint, run }) => <MenuResult hint={hint} key={id} onPick={run} title={title} value={id} />);
}
