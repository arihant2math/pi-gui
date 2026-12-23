// A folder's trust as a settings row in a list of its own: the saved decision that holds for it, and a pick that
// saves another, as pi's `/trust` does. Nothing for a folder without pi resources of its own: there is nothing to
// trust.

import { useEffect, useState } from "react";
import type { Methods } from "../../protocol/methods.ts";
import { PickRow, RowList, type RowOption } from "../settings/rows.tsx";
import { shortPath, useInfo } from "../stores/info.ts";
import { useServer } from "../transport/server.ts";
import { messages } from "./messages.ts";
import { nameOf, parentOf } from "./paths.ts";

type Trust = Methods["global.trust"]["result"];
type Choice = "trust" | "parent" | "distrust";

/** The trust row of `cwd` (see the file's head). */
export function TrustRow({ cwd }: { cwd: string }) {
	const server = useServer();
	const home = useInfo()?.home;
	const [read, setRead] = useState<{ cwd: string; trust: Trust }>();
	useEffect(() => {
		let gone = false;
		// Without an answer there is no row: nothing of the folder's trust is claimed.
		const load = () =>
			server.call("global.trust", { cwd }).then(
				(trust) => (gone ? undefined : setRead({ cwd, trust })),
				() => {},
			);
		void load();
		const stop = server.on("global.changed", ({ what }) => {
			if (what === "settings") void load();
		});
		return () => {
			gone = true;
			stop();
		};
	}, [server, cwd]);
	if (read === undefined || read.cwd !== cwd || !read.trust.hasResources) return null;

	const { saved } = read.trust;
	const parent = parentOf(cwd);
	const options: RowOption<Choice>[] = [
		{ value: "trust", label: messages.rowTrust },
		...(parent === undefined ? [] : [{ value: "parent" as const, label: messages.rowParent(nameOf(parent)) }]),
		{ value: "distrust", label: messages.rowDistrust },
	];
	// The decision of a folder further up is none of the picks: the row says whose it is.
	const value = saved?.own === true ? (saved.trusted ? "trust" : "distrust") : "";
	const inherited =
		saved === undefined
			? messages.notDecided
			: (saved.trusted ? messages.trustedWith : messages.notTrustedWith)(shortPath(saved.path, home));
	return (
		<RowList>
			<PickRow<Choice | "">
				description={messages.rowHint}
				label={messages.row}
				onPick={(choice) =>
					server.call("global.setTrust", {
						cwd,
						trusted: choice !== "distrust",
						remember: true,
						parent: choice === "parent",
					})
				}
				options={options}
				placeholder={inherited}
				value={value}
			/>
		</RowList>
	);
}
